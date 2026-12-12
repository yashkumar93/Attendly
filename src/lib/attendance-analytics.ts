import type { AttendanceHistory, AttendanceRecord, Period, Student } from './types/database'
import { OUTCOME_OPTIONS } from './wheel/remoteTypes'
import { PERIOD_TIMINGS } from './period-config'

export type RosterStudent = Pick<Student, 'id' | 'name' | 'roll_number'>
export type Slot = Pick<Period, 'id' | 'date' | 'class_id' | 'period_number' | 'start_time' | 'end_time'>
export type Mark = Pick<AttendanceRecord, 'id' | 'period_id' | 'student_id' | 'status' | 'marked_at'>
export type Edit = Pick<AttendanceHistory, 'attendance_id' | 'previous_status' | 'changed_by' | 'changed_at'>
export type Spin = { winner_student_id: number; outcome_tag: string | null; undone: boolean }
type Observation = { mark: Mark; period: Slot }
const DAY = 86_400_000
export const DECLINE_POINTS = 10

export function istDate(timestamp: number) {
  return new Date(timestamp + 330 * 60_000).toISOString().slice(0, 10)
}

function instant(period: Slot, time: string) {
  return Date.parse(period.date + 'T' + time + '+05:30')
}

export function attendanceRate(present: number, total: number) {
  return total ? 100 * present / total : null
}

export function recovery75(present: number, total: number) {
  if (!total) return null
  const gap = 3 * total - 4 * present
  return gap > 0 ? { attend: true, count: gap } : { attend: false, count: Math.floor(-gap / 3) || 0 }
}

function observations(marks: Mark[], periods: Slot[], now: number) {
  const slots = new Map(periods.filter(p => instant(p, p.start_time) <= now).map(p => [p.id, p]))
  const rows: Observation[] = []
  for (const mark of marks) {
    const period = slots.get(mark.period_id)
    if (period && (mark.status === 'Present' || mark.status === 'Absent')) rows.push({ mark, period })
  }
  return rows.sort((a, b) => a.period.date.localeCompare(b.period.date)
    || a.period.start_time.localeCompare(b.period.start_time) || a.period.id - b.period.id)
}

export function studentReport(roster: RosterStudent[], marks: Mark[], periods: Slot[], now: number) {
  const start = istDate(now - 13 * DAY)
  const students = new Map(roster.map(student => [student.id, {
    ...student, total: 0, present: 0, recentTotal: 0, recentPresent: 0, streak: 0,
  }]))
  for (const { mark, period } of observations(marks, periods, now)) {
    const row = students.get(mark.student_id)
    if (!row) continue
    const present = Number(mark.status === 'Present')
    row.total++
    row.present += present
    row.streak = present ? 0 : row.streak + 1
    if (period.date >= start) {
      row.recentTotal++
      row.recentPresent += present
    }
  }
  return Array.from(students.values(), row => {
    const rate = attendanceRate(row.present, row.total)
    const recent = attendanceRate(row.recentPresent, row.recentTotal)
    const drop = rate !== null && recent !== null && row.total > row.recentTotal ? rate - recent : null
    return { ...row, rate, recent, drop, recovery: recovery75(row.present, row.total) }
  }).sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.name.localeCompare(b.name))
}

function slotNumber(p: Slot) {
  return p.period_number ?? PERIOD_TIMINGS.find(slot => slot.start_time === p.start_time.slice(0, 5))?.period_number ?? null
}

type Bucket = { label: string; present: number; total: number }
function tally(map: Map<string, Bucket>, key: string, present: boolean) {
  const row = map.get(key) ?? {label: key, total: 0, present: 0}
  row.total++
  row.present += Number(present)
  map.set(key, row)
}

export function patternReport(roster: RosterStudent[], marks: Mark[], periods: Slot[], now: number) {
  const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const days = new Map(weekdays.map(label => [label, { label, total: 0, present: 0 }]))
  const slots = new Map<string, Bucket>(PERIOD_TIMINGS.map(p => {
    const label = String(p.period_number)
    return [label, { label, total: 0, present: 0 }]
  }))
  const months = new Map<string, Bucket>()
  type DayMark = { slot: number | null; time: string; present: boolean }
  const perDay = new Map<string, { studentId: number; date: string; marks: DayMark[] }>()
  for (const { mark, period } of observations(marks, periods, now)) {
    const present = mark.status === 'Present'
    const slot = slotNumber(period)
    tally(days, weekdays[(new Date(period.date).getUTCDay() + 6) % 7], present)
    tally(slots, slot === null ? 'Unnumbered' : String(slot), present)
    tally(months, period.date.slice(0, 7), present)
    const key = period.date + '/' + mark.student_id
    const day = perDay.get(key) ?? {studentId: mark.student_id, date: period.date, marks: []}
    day.marks.push({slot, time: period.start_time.slice(0, 5), present})
    perDay.set(key, day)
  }
  const students = new Map(roster.map(s => [s.id, s]))
  const mixed = Array.from(perDay.values())
    .filter(d => d.marks.some(m => m.present) && d.marks.some(m => !m.present))
    .map(d => {
      const afternoon = d.marks.filter(m => m.slot !== null && m.slot >= 5)
      const afterLunch = d.marks.some(m => m.slot !== null && m.slot < 5 && m.present)
        && afternoon.some(m => m.slot === 5) && afternoon.every(m => !m.present)
      const student = students.get(d.studentId)
      return {...d, name: student?.name ?? 'Unknown student', roll: student?.roll_number ?? '', afterLunch}
    }).sort((a,b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name))
  return { weekdays: [...days.values()], periods: [...slots.values()], months: [...months.values()].reverse(), mixed }
}

function median(values: number[]) {
  if (!values.length) return null
  const sorted = values.sort((a,b) => a-b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1] + sorted[middle]) / 2
}

export function qualityReport(periods: Slot[], marks: Mark[], history: Edit[], profiles: { id: string; full_name: string }[], classes: {id: number; class_name: string}[], now: number) {
  const ended = new Map(periods.filter(p => instant(p, p.end_time) <= now).map(p => [p.id, p]))
  const classNames = new Map(classes.map(c => [c.id, c.class_name]))
  const firstMarks = new Map<number, number>()
  const records = new Set<number>()
  const markedPeriods = new Set<number>()
  const recordDelays: number[] = []
  for (const m of marks) {
    const period = ended.get(m.period_id)
    if (!period) continue
    markedPeriods.add(period.id)
    records.add(m.id)
    const stamp = Date.parse(m.marked_at)
    if (!Number.isFinite(stamp)) continue
    firstMarks.set(period.id, Math.min(stamp, firstMarks.get(period.id) ?? Infinity))
    recordDelays.push((stamp - instant(period, period.start_time)) / 60_000)
  }
  const periodsWithDelay = Array.from(ended.values(), p => {
    const stamp = firstMarks.get(p.id)
    return { id: p.id, date: p.date, className: classNames.get(p.class_id) ?? String(p.class_id), slot: slotNumber(p), time: p.start_time.slice(0,5),
      marked: markedPeriods.has(p.id), delay: stamp === undefined ? null : (stamp - instant(p, p.start_time)) / 60_000 }
  }).sort((a,b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || a.id-b.id)
  const staff = new Map(profiles.map(p => [p.id, p.full_name]))
  const edited = new Set<number>()
  const changes = new Map<string, { key: string; staff: string; date: string; latest: string; count: number }>()
  let edits = 0
  for (const event of history) {
    if (event.previous_status === null || !records.has(event.attendance_id)) continue
    edits++
    edited.add(event.attendance_id)
    const timestamp = Date.parse(event.changed_at)
    const date = istDate(timestamp)
    const key = event.changed_by + '/' + date
    const row = changes.get(key) ?? {key, staff: staff.get(event.changed_by) ?? 'Unknown staff', date, latest: event.changed_at, count: 0}
    row.count++
    if (timestamp > Date.parse(row.latest)) row.latest = event.changed_at
    changes.set(key,row)
  }
  return {past: ended.size, marked: markedPeriods.size, totalRecords: records.size, medianDelay: median(recordDelays),
    edits, editedRecords: edited.size, periods: periodsWithDelay,
    changes: [...changes.values()].sort((a,b) => Date.parse(b.latest)-Date.parse(a.latest))}
}

export function wheelReport(roster: RosterStudent[], spins: Spin[]) {
  const outcomes = new Map<string, number>(OUTCOME_OPTIONS.map(tag => [tag, 0]))
  const students = new Map(roster.map(s => [s.id, {...s, picks: 0}]))
  let total = 0
  for (const spin of spins) {
    if (spin.undone) continue
    total++
    const tag = spin.outcome_tag?.trim() || 'Untagged'
    outcomes.set(tag, (outcomes.get(tag) ?? 0) + 1)
    const student = students.get(spin.winner_student_id) ?? {id: spin.winner_student_id, name: 'Unknown student', roll_number: '', picks: 0}
    student.picks++
    students.set(student.id, student)
  }
  return {total, outcomes: Array.from(outcomes, ([label,count]) => ({label,count})),
    students: [...students.values()].sort((a,b) => a.name.localeCompare(b.name) || a.id-b.id)}
}
