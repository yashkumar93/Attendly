import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { performance } from 'node:perf_hooks'
import ts from 'typescript'

// Pass additional revisions to alternate measured runs in the same process.
const sources = process.argv.slice(2)
if (!sources.length) sources.push('src/lib/google/sheets.ts')
const delay = Number(process.env.SHEETS_BENCHMARK_RTT ?? 45)
const runs = Number(process.env.SHEETS_BENCHMARK_RUNS ?? 7)
const revisions = sources.map(source => ({
  source,
  compiled: ts.transpileModule(readFileSync(source, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
}))
const fixtures = process.env.SHEETS_BENCHMARK_ACCEPTANCE === '1' ? [
  { name: 'large-export', tabs: 7, students: 141, days: 247, createNewTabs: true },
  { name: 'empty-holiday-register', tabs: 1, students: 0, days: 1, createNewTabs: true },
] : [
  { name: 'new-seven-tabs', tabs: 7, students: 50, days: 31, createNewTabs: true },
  { name: 'refresh-seven-tabs', tabs: 7, students: 50, days: 31, createNewTabs: false },
  { name: 'single-period', tabs: 1, students: 50, days: 1, createNewTabs: true },
  { name: 'refresh-and-expand', tabs: 7, students: 71, days: 43, createNewTabs: false },
]

async function measure(fixture, compiled) {
  const { tabs, students: count, days, createNewTabs } = fixture
  const students = Array.from({ length: count }, (_, id) => ({
    id, name: 'Student ' + id, rollNumber: String(id).padStart(3, '0'),
  }))
  const dates = Array.from({ length: days }, (_, index) => new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10))
  const holidays = new Map([[dates[0], 'Holiday · Festival']])
  const sessions = Array.from({ length: tabs }, (_, index) => ({
    sessionTitle: 'Session ' + (index + 1),
    periodNumber: index + 1,
    dates, students, holidays,
    attendanceMap: new Map(students.map(({ id }) => [id, new Map(dates.slice(1).map((date, d) =>
      [date, (id + index + d) % 3 ? 'Present' : 'Absent']))])),
  }))

  const sheetByTitle = new Map()
  const sheetById = new Map()
  const counts = {}
  let nextId = 10
  function addSheet(properties) {
    const sheet = { properties: { sheetId: nextId++, ...properties }, formatting: [] }
    sheetByTitle.set(properties.title, sheet)
    sheetById.set(sheet.properties.sheetId, sheet)
    return sheet
  }
  if (!createNewTabs) {
    for (const { sessionTitle } of sessions) {
      addSheet({ title: sessionTitle, gridProperties: { rowCount: 52, columnCount: 33 } }).values = [['Old content']]
    }
  }
  const roundTrip = async (name, fn) => {
    counts[name] = (counts[name] ?? 0) + 1
    await setTimeout(delay)
    return fn()
  }
  const clear = range => {
    const title = range.split('!')[0].slice(1, -1)
    sheetByTitle.get(title).values = []
  }
  const write = ({ range, values }) => {
    const title = range.split('!')[0].slice(1, -1)
    const sheet = sheetByTitle.get(title)
    assert.ok(values.length <= sheet.properties.gridProperties.rowCount)
    assert.ok(values[1].length <= sheet.properties.gridProperties.columnCount)
    sheet.values = values
  }
  const spreadsheets = {
    get: () => roundTrip('get', () => ({
      data: { sheets: [...sheetById.values()].map(sheet => ({ properties: structuredClone(sheet.properties) })) },
    })),
    batchUpdate: ({ requestBody }) => roundTrip('batchUpdate', () => ({
      data: { replies: requestBody.requests.map(request => {
        if (request.addSheet) return { addSheet: { properties: addSheet(request.addSheet.properties).properties } }
        const operation = Object.values(request)[0]
        const sheetId = operation.properties?.sheetId ?? operation.range?.sheetId ??
          operation.rule?.ranges?.[0]?.sheetId ?? operation.filter?.range?.sheetId ?? operation.sheetId
        const sheet = sheetById.get(sheetId)
        assert.ok(sheet, 'formatting must reference an existing sheet')
        if (request.updateSheetProperties) Object.assign(sheet.properties.gridProperties, operation.properties.gridProperties)
        sheet.formatting.push(request)
        return {}
      }) },
    })),
    values: {
      clear: ({ range }) => roundTrip('clear', () => clear(range)),
      batchClear: ({ requestBody }) => roundTrip('batchClear', () => requestBody.ranges.forEach(clear)),
      update: ({ range, valueInputOption, requestBody }) => roundTrip('updateValues', () => {
        assert.equal(valueInputOption, 'RAW')
        write({ range, ...requestBody })
      }),
      batchUpdate: ({ requestBody }) => roundTrip('batchUpdateValues', () => {
        assert.equal(requestBody.valueInputOption, 'RAW')
        requestBody.data.forEach(write)
      }),
    },
  }
  const fixtureModule = { exports: {} }
  new Function('require', 'module', 'exports', 'process', compiled)(name => {
    assert.equal(name, 'googleapis')
    return { google: { auth: { GoogleAuth: class {} }, sheets: () => ({ spreadsheets }), drive: () => ({}) } }
  }, fixtureModule, fixtureModule.exports, { env: {
    GOOGLE_SPREADSHEET_ID: 'benchmark-fixture-sheet',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sample@example.test',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: 'mock',
  } })

  const start = performance.now()
  const url = await fixtureModule.exports.createBulkSessionSheets(sessions, { createNewTabs })
  const ms = performance.now() - start
  assert.match(url, /#gid=10$/)
  assert.equal(sheetById.size, tabs)
  for (const [index, sheet] of [...sheetById.values()].entries()) {
    assert.equal(sheet.values.length, count + 2)
    assert.equal(sheet.values[0][0], 'Attendance')
    assert.deepEqual(sheet.values[1].slice(0, 2), ['Name', 'Roll Number'])
    assert.match(sheet.values[1][2], /Holiday.*Festival/)
    assert.equal(sheet.values[1].length, days + 2)
    students.forEach(({ id, name, rollNumber }) => {
      assert.deepEqual(sheet.values[id + 2], [name, rollNumber, '', ...dates.slice(1).map((_, d) =>
        (id + index + d) % 3 ? 'Present' : 'Absent')])
    })
    assert.equal(sheet.properties.gridProperties.frozenRowCount, 2)
    for (const name of ['setBasicFilter', 'setDataValidation', 'mergeCells', 'addConditionalFormatRule']) {
      assert.ok(sheet.formatting.some(request => request[name]), name)
    }
  }
  return { ms, counts }
}

console.log(JSON.stringify({ sources, node: process.version, typescript: ts.version, simulatedRttMs: delay, runs }))
for (const fixture of fixtures) {
  const samples = revisions.map(revision => ({ ...revision, results: [], failures: 0 }))
  for (let i = 0; i < runs; i++) {
    const order = i % 2 ? [...samples].reverse() : samples
    for (const sample of order) {
      try { sample.results.push(await measure(fixture, sample.compiled)) } catch (error) {
        sample.failures++
        console.error(fixture.name, sample.source, error)
      }
    }
  }
  for (const { source, results, failures } of samples) {
    const times = results.map(result => result.ms).sort((a, b) => a - b)
    const quantile = p => Math.round(times[Math.ceil(times.length * p) - 1])
    const requests = results[0]?.counts ?? {}
    console.log(JSON.stringify({
      source, ...fixture, failures, p50Ms: quantile(.5), p95Ms: quantile(.95),
      requests: Object.values(requests).reduce((sum, count) => sum + count, 0), calls: requests,
    }))
    if (failures) process.exitCode = 1
  }
}
