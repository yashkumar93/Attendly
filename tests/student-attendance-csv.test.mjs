import assert from 'node:assert/strict'
import test from 'node:test'
import Papa from 'papaparse'
import { studentAttendanceCsv, validStudentRange } from '../src/lib/student-attendance-csv.ts'
import { readAll } from '../src/lib/supabase/read-all.ts'

test('inclusive date range allows one day and rejects invalid or reversed dates', () => {
  assert.ok(validStudentRange('2024-02-29', '2024-02-29'))
  assert.ok(validStudentRange('2025-12-31', '2026-01-01'))
  assert.equal(validStudentRange('2026-02-29', '2026-03-01'), false)
  assert.equal(validStudentRange('2026-03-02', '2026-03-01'), false)
  assert.equal(validStudentRange('', undefined), false)
})

test('report separates students by ID, counts marked periods and preserves unmarked cells', () => {
  const students = ['Lee, Sam', '=formula', 'Kim'].map((name, index) => ({
    id: index + 1, name, roll_number: 'R1', class_id: index + 1, status: 'active',
  }))
  const classes = new Map([[1, 'A'], [2, 'B'], [3, 'C']])
  const mark = (student_id, period_number, status) => ({
    student_id, status,
    periods: { id: period_number, period_number, date: '2026-01-01', start_time: period_number === 1 ? '09:00' : '10:00' },
  })
  const marks = [mark(1, 2, 'Absent'), mark(2, 1, 'Present'), mark(1, 1, 'Present')]
  const { csv } = studentAttendanceCsv(students, marks, classes)
  const [headers, first, second, third] = Papa.parse(csv).data
  assert.deepEqual(headers.slice(-2), ['2026-01-01 09:00 P1', '2026-01-01 10:00 P2'])
  assert.deepEqual(first, ['R1', 'Lee, Sam', 'A', '2', '1', '1', '50.00%', 'Present', 'Absent'])
  assert.deepEqual(second, ['R1', "'=formula", 'B', '1', '1', '0', '100.00%', 'Present', ''])
  assert.deepEqual(third.slice(3), ['0', '0', '0', '', '', ''])
})

test('pagination continues past short pages and propagates errors', async () => {
  const rows = Array.from({ length: 1251 }, (_, i) => ({ id: 2 * i + 1 }))
  const page = (cursor = 0) => ({ data: rows.filter(r => r.id > cursor).slice(0, 128) })
  assert.deepEqual(await readAll(() => ({ ...page(), gt: (_, id) => page(id) })), rows)
  await assert.rejects(readAll(() => ({ ...page(), gt: () => ({ error: { message: 'offline' } }) })), /offline/)
})
