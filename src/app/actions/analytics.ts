import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { istDate, patternReport, qualityReport, studentReport, wheelReport } from '@/lib/attendance-analytics'

export type ReportName = 'students' | 'patterns' | 'quality' | 'wheel'

type PageResult<T> = PromiseLike<{ data: T[] | null; error: {message: string} | null }>
type OrderedPage<T> = PageResult<T> & { gt(column: 'id', cursor: number | string): PageResult<T> }

// Reading by the last returned ID also works when the API caps responses
// below the requested page size, or rows are deleted between reads.
async function readAll<T extends {id: number | string}>(query: () => OrderedPage<T>) {
  const rows: T[] = []
  let cursor: number | string | undefined
  while (true) {
    const page = query()
    const {data, error} = await (cursor === undefined ? page : page.gt('id', cursor))
    if (error) throw new Error(error.message)
    if (!data?.length) return rows
    rows.push(...data)
    cursor = data[data.length - 1].id
  }
}

export async function loadReport(view: ReportName) {
  const db = await createClient()
  const now = Date.now()
  const students = () => readAll(() => db.from('students')
    .select('id,name,roll_number').order('id').limit(1000))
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
