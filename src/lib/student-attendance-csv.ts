import Papa from 'papaparse'
import type { AttendanceRecord, Period, Student } from './types/database'

export type ReportStudent = Pick<Student, 'id' | 'name' | 'roll_number' | 'class_id' | 'status'>
export type ReportMark = Pick<AttendanceRecord, 'id' | 'student_id' | 'status'> & {
  periods: Pick<Period, 'id' | 'date' | 'class_id' | 'period_number' | 'start_time'>
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function validStudentRange(from: unknown, to: unknown) {
  return validDate(from) && validDate(to) && from <= to
}

export function studentAttendanceCsv(
  students: ReportStudent[],
  marks: ReportMark[],
  classes: Map<number, string>,
  classId?: number,
  holidays: ReadonlyMap<string, string> = new Map(),
) {
  const byStudent = new Map<number, Map<string, ReportMark['status']>>()
  const columns = new Set<string>()
  for (const { student_id, status, periods: period } of marks) {
    if (status !== 'Present' && status !== 'Absent') continue
    const row = byStudent.get(student_id) ?? new Map<string, ReportMark['status']>()
    const number = period.period_number == null ? '' : ` P${period.period_number}`
    const slot = `${period.date} ${period.start_time.slice(0, 5)}${number}`
    // Preserve distinct sessions even if two periods share a start time and number.
    const column = row.has(slot) ? `${slot} (#${period.id})` : slot
    columns.add(column)
    row.set(column, status)
    byStudent.set(student_id, row)
  }

  const slots = [...columns, ...holidays.keys()].sort()
  // Keep unmarked active students and any former students with historical marks.
  const roster = students.filter(s => byStudent.has(s.id) ||
    (s.status === 'active' && (classId === undefined || s.class_id === classId)))
  const className = (s: ReportStudent) => classes.get(classId ?? s.class_id) ?? ''
  const sort = new Intl.Collator('en', { numeric: true })
  roster.sort((a, b) => sort.compare(className(a), className(b)) || sort.compare(a.roll_number, b.roll_number))
  const rows = roster.map(student => {
    const row = byStudent.get(student.id)
    const total = row?.size ?? 0
    const present = row ? [...row.values()].filter(value => value === 'Present').length : 0
    return [
      student.roll_number, student.name, className(student), total, present, total - present,
      total ? `${(100 * present / total).toFixed(2)}%` : '',
      ...slots.map(slot => row?.get(slot) ?? ''),
    ]
  })
  const headers = ['Roll Number', 'Student Name', 'Class', 'Marked Periods', 'Present', 'Absent', 'Attendance %',
    ...slots.map(slot => holidays.has(slot) ? slot + ' · ' + holidays.get(slot) : slot)]
  return {
    csv: '\uFEFF' + Papa.unparse([headers, ...rows], { escapeFormulae: true }),
    studentCount: roster.length,
  }
}
