import 'server-only'
import { readAll } from '@/lib/supabase/read-all'

import { createClient } from '@/lib/supabase/server'
import { istDate, patternReport, qualityReport, studentReport, wheelReport, type Slot, type RosterStudent } from '@/lib/attendance-analytics'
import type { AttendanceRecord } from '@/lib/types/database'

export type ReportName = 'students' | 'student' | 'patterns' | 'quality' | 'wheel'

type StudentEntry = RosterStudent & { classes: { class_name: string } | null }
type StudentMark = Pick<AttendanceRecord, 'id' | 'status' | 'remark'> & {
  periods: Slot & { subjects: { subject_name: string } | null }
}

export async function loadReport(view: ReportName, studentId?: number) {
  const db = await createClient()
  const now = Date.now()
  const students = () => readAll(() => db.from('students')
    .select('id,name,roll_number').order('id').limit(1000))
  if (view === 'student') {
    const roster = await readAll<StudentEntry>(() => {
      const query = db.from('students')
        .select<string, StudentEntry>('id,name,roll_number,classes(class_name)').order('id').limit(1000)
      return studentId === undefined ? query : query.eq('id', studentId)
    })
    const student = studentId === undefined ? undefined : roster.find(s => s.id === studentId)
    const records = student ? await readAll<StudentMark>(() => db.from('attendance')
      .select<string, StudentMark>('id,status,remark,periods!inner(id,date,class_id,period_number,start_time,end_time,subjects(subject_name))')
      .eq('student_id', student.id).lte('periods.date', istDate(now)).order('id').limit(1000)) : []
    const marks = records.filter(({ periods, status }) =>
      (status === 'Present' || status === 'Absent') &&
      Date.parse(periods.date + 'T' + periods.start_time + '+05:30') <= now
    ).map(({ id, status, remark, periods: p }) => ({
      id, status, remark, date: p.date, slot: p.period_number,
      start: p.start_time.slice(0, 5), end: p.end_time.slice(0, 5), subject: p.subjects?.subject_name,
    })).sort((a, b) => b.date.localeCompare(a.date) || a.start.localeCompare(b.start) || a.id - b.id)
    return { view, data: { roster, student, marks, requested: studentId !== undefined } } as const
  }
  if (view === 'wheel') {
    const [roster, spins] = await Promise.all([students(), readAll(() => db.from('wheel_spins')
      .select('id,winner_student_id,outcome_tag,undone').eq('undone', false).order('id').limit(1000))])
    return {view, data: wheelReport(roster, spins)} as const
  }
  const periods = readAll(() => db.from('periods')
    .select('id,date,class_id,period_number,start_time,end_time').lte('date', istDate(now)).order('id').limit(1000))
  const marks = readAll(() => db.from('attendance')
    .select('id,period_id,student_id,status,marked_at').order('id').limit(1000))
  if (view === 'quality') {
    const [slots, records, edits, staff, classes] = await Promise.all([periods, marks,
      readAll(() => db.from('attendance_history').select('id,attendance_id,previous_status,changed_by,changed_at')
        .not('previous_status','is',null).order('id').limit(1000)),
      readAll(() => db.from('profiles').select('id,full_name').order('id').limit(1000)),
      readAll(() => db.from('classes').select('id,class_name').order('id').limit(1000)),
    ])
    return {view, data: qualityReport(slots, records, edits, staff, classes, now)} as const
  }
  const [slots, records, roster] = await Promise.all([periods, marks, students()])
  if (view === 'patterns') return {view, data: patternReport(roster, records, slots, now)} as const
  return {view, data: studentReport(roster, records, slots, now)} as const
}
export type AnalyticsReport = Awaited<ReturnType<typeof loadReport>>
