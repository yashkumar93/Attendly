/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server'
import Papa from 'papaparse'
import { createClient } from '@/lib/supabase/server'
import { readAll } from '@/lib/supabase/read-all'
import { studentAttendanceCsv, validStudentRange, type ReportMark, type ReportStudent } from '@/lib/student-attendance-csv'
import type { Class, Period } from '@/lib/types/database'
import {
  createBulkSessionSheets,
  getSessionTitle,
  type AttendanceRow,
  type BulkSessionData,
  type BulkSessionStudent,
} from '@/lib/google/sheets'

type SessionMark = {
  id: number
  student_id: number
  status: string
  students: Pick<ReportStudent, 'id' | 'name' | 'roll_number'> | null
  periods: Pick<Period, 'id' | 'date' | 'class_id' | 'period_number' | 'start_time' | 'end_time'>
}

/**
 * POST /api/export
 * Body: { date?, dateFrom?, dateTo?, classId?, periodId?, rangePeriodId?, studentId?,
 *         format?: 'csv' | 'student_csv' | 'sheets' | 'sheets_bulk' }
 *
 * Returns:
 *   - format=csv         → CSV file download
 *   - format=sheets      → JSON { url } with new session tabs in the bulk matrix layout
 *   - format=sheets_bulk → JSON { url, tabCount } — 7 session sub-sheets (1st Session to 7th Session) in date matrix format
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify admin or instructor role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = (profile as any)?.role
    if (!profile || (role !== 'admin' && role !== 'instructor')) {
      return NextResponse.json({ error: 'Admin or instructor access required' }, { status: 403 })
    }

    const body = await request.json()
    const { date, dateFrom, dateTo, classId, periodId, rangePeriodId, format = 'csv' } = body
    if (format === 'student_csv' && !validStudentRange(dateFrom, dateTo)) {
      return NextResponse.json({ error: 'Choose a valid start and end date in order.' }, { status: 400 })
    }

    const holidays = new Map<string, string>()
    if (!periodId) {
      let query = supabase.from('schedule_holidays').select('date, name').order('date')
      if (dateFrom && dateTo) query = query.gte('date', dateFrom).lte('date', dateTo)
      else if (date) query = query.eq('date', date)
      const { data, error } = await query
      if (error) throw new Error(error.message)
      for (const day of data ?? []) holidays.set(day.date, day.name === 'Holiday' ? 'Holiday' : 'Holiday · ' + day.name)
    }

    if (format === 'student_csv') {
      const { studentId } = body
      if ([studentId, classId].some(id => id !== undefined && (!Number.isSafeInteger(id) || id <= 0))) {
        return NextResponse.json({ error: 'Choose a valid class and student.' }, { status: 400 })
      }

      const [students, marks, classes] = await Promise.all([
        readAll<ReportStudent>(() => {
          const query = supabase.from('students').select('id, name, roll_number, class_id, status')
            .order('id').limit(1000)
          return studentId ? query.eq('id', studentId) : query
        }),
        readAll<ReportMark>(() => {
          let query = supabase.from('attendance')
            .select<string, ReportMark>('id, student_id, status, periods!inner(id, date, class_id, period_number, start_time)')
            .gte('periods.date', dateFrom).lte('periods.date', dateTo)
            .order('id').limit(1000)
          if (classId) query = query.eq('periods.class_id', classId)
          if (studentId) query = query.eq('student_id', studentId)
          return query
        }),
        readAll<Pick<Class, 'id' | 'class_name'>>(() => supabase.from('classes')
          .select('id, class_name').order('id').limit(1000)),
      ])
      if ((!marks.length && !holidays.size) || !students.length) {
        return NextResponse.json({ error: 'No attendance found. Try another date range or student.' }, { status: 404 })
      }

      const names = new Map(classes.map(c => [c.id, c.class_name]))
      const { csv, studentCount } = studentAttendanceCsv(students, marks, names, classId, holidays)
      const scope = studentId ? students[0].name : `${studentCount} students`
      const { error } = await supabase.from('export_logs').insert({
        scope_description: ['By student', scope, names.get(classId), `${dateFrom} to ${dateTo}`].filter(Boolean).join(' · '),
        google_sheet_url: null,
        exported_by: user.id,
      })
      if (error) console.warn('Could not insert student export log:', error.message)

      const filename = `attendance-${studentId ? 'student-' + studentId : 'by-student'}-${dateFrom}-to-${dateTo}.csv`
      return new NextResponse(csv, { headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
      } })
    }

    if (format === 'sheets' || format === 'sheets_bulk') {
      const bulk = format === 'sheets_bulk'
      const { studentId } = body
      const requestedPeriodId = bulk ? undefined : periodId || rangePeriodId
      if ([requestedPeriodId, studentId, classId].some(id => id !== undefined && (!Number.isSafeInteger(id) || id <= 0))) {
        return NextResponse.json({ error: 'Choose a valid class, period and student.' }, { status: 400 })
      }

      let selectedPeriod: Pick<Period, 'id' | 'date' | 'class_id' | 'period_number' | 'start_time' | 'subject_id'> | undefined
      if (requestedPeriodId) {
        const { data, error } = await supabase.from('periods')
          .select('id,date,class_id,period_number,start_time,subject_id').eq('id', requestedPeriodId).maybeSingle()
        if (error) throw new Error(error.message)
        if (!data) return NextResponse.json({ error: 'This period is unavailable. Choose another period.' }, { status: 404 })
        selectedPeriod = data
      }

      const range = Boolean(dateFrom || dateTo)
      const start = range ? dateFrom : selectedPeriod?.date ?? date
      const end = range ? dateTo : start
      if (!validStudentRange(start, end)) {
        return NextResponse.json({ error: 'Choose a valid date or date range.' }, { status: 400 })
      }
      const first = Date.parse(start)
      const last = Date.parse(end)
      if ((last - first) / 86400000 + 3 > 18278) {
        return NextResponse.json({ error: 'Choose a shorter date range for Google Sheets.' }, { status: 400 })
      }
      const dates: string[] = []
      for (let day = first; day <= last; day += 86400000) dates.push(new Date(day).toISOString().slice(0, 10))

      const exportClass = classId || (!range ? selectedPeriod?.class_id : undefined)
      const [roster, records] = await Promise.all([
        readAll<Pick<ReportStudent, 'id' | 'roll_number' | 'name'>>(() => {
          let query = supabase.from('students').select('id,name,roll_number').order('id').limit(1000)
          query = studentId ? query.eq('id', studentId) : query.eq('status', 'active')
          return exportClass ? query.eq('class_id', exportClass) : query
        }),
        readAll<SessionMark>(() => {
          let query = supabase.from('attendance')
            .select<string, SessionMark>('id,student_id,status,students(id,name,roll_number),periods!inner(id,date,class_id,period_number,start_time,end_time)')
            .gte('periods.date', start).lte('periods.date', end).order('id').limit(1000)
          if (studentId) query = query.eq('student_id', studentId)
          if (exportClass) query = query.eq('periods.class_id', exportClass)
          if (selectedPeriod && !range) query = query.eq('period_id', selectedPeriod.id)
          if (selectedPeriod && range) {
            query = query.eq('periods.start_time', selectedPeriod.start_time)
            query = selectedPeriod.period_number == null ? query.is('periods.period_number', null) :
              query.eq('periods.period_number', selectedPeriod.period_number)
            if (selectedPeriod.subject_id) query = query.eq('periods.subject_id', selectedPeriod.subject_id)
          }
          return query
        }),
      ])

      const students = new Map<number, BulkSessionStudent>()
      for (const student of [...roster, ...records.flatMap(record => record.students ? [record.students] : [])]) {
        students.set(student.id, { id: student.id, name: student.name, rollNumber: student.roll_number })
      }
      if ((!students.size && !holidays.size) || (studentId && !students.has(studentId))) {
        return NextResponse.json({ error: 'No students found for the selected scope.' }, { status: 404 })
      }
      const sortedStudents = Array.from(students.values()).sort((a, b) =>
        a.rollNumber.localeCompare(b.rollNumber, 'en', { numeric: true }))
      const scope = start === end ? start : start + ' to ' + end
      const exportId = crypto.randomUUID().slice(0, 8)

      const sessions = new Map<string, BulkSessionData>()
      const sessionFor = (label: string, periodNumber: number) => {
        let session = sessions.get(label)
        if (!session) {
          session = {
            sessionTitle: bulk ? label : `${label} · ${scope} · ${exportId}`,
            periodNumber, dates, students: sortedStudents, attendanceMap: new Map(), holidays,
          }
          sessions.set(label, session)
        }
        return session
      }
      const selectedLabel = selectedPeriod && (selectedPeriod.period_number
        ? getSessionTitle(selectedPeriod.period_number)
        : 'Session ' + selectedPeriod.start_time.slice(0, 5).replace(':', 'h'))
      if (selectedPeriod && selectedLabel) {
        sessionFor(selectedLabel, selectedPeriod.period_number ?? 0)
      } else {
        for (let number = 1; number <= 7; number++) sessionFor(getSessionTitle(number), number)
      }

      for (const { periods: period, student_id, status } of records) {
        const number = period.period_number ?? 0
        if (bulk && (number < 1 || number > 7)) continue
        const label = selectedLabel || (number
          ? getSessionTitle(number)
          : 'Session ' + period.start_time.slice(0, 5).replace(':', 'h'))
        const session = sessionFor(label, number)
        let marks = session.attendanceMap.get(student_id)
        if (!marks) {
          marks = new Map()
          session.attendanceMap.set(student_id, marks)
        }
        marks.set(period.date, status)
      }

      const tabs = Array.from(sessions.values())
      const url = await createBulkSessionSheets(tabs, { createNewTabs: !bulk })
      const { error } = await supabase.from('export_logs').insert({
        scope_description: [scope, selectedLabel || `${tabs.length} session tabs`, studentId ? students.get(studentId)?.name : undefined]
          .filter(Boolean).join(' · '),
        google_sheet_url: url,
        exported_by: user.id,
      })
      if (error) console.warn('Could not insert Google Sheets export log:', error.message)
      return NextResponse.json({ url, tabCount: tabs.length })
    }

    // If a representative period slot is selected (rangePeriodId), resolve its details once
    let refPeriodData: any = null
    if (rangePeriodId) {
      const { data: refPeriod } = await supabase
        .from('periods')
        .select('period_number, start_time, end_time, subjects(subject_name)')
        .eq('id', rangePeriodId)
        .single()
      refPeriodData = refPeriod
    }

    // Build attendance query
    let query = supabase
      .from('attendance')
      .select(`
        status, marked_at, remark, marked_by,
        students(name, roll_number),
        periods!inner(
          id, date, start_time, end_time, period_type, period_number,
          classes(class_name)
        )
      `)

    if (periodId) {
      query = query.eq('periods.id', periodId)
    } else if (date) {
      query = query.eq('periods.date', date)
    } else if (dateFrom && dateTo) {
      query = query.gte('periods.date', dateFrom).lte('periods.date', dateTo)
      // Filter by period_number + start_time across the date range
      if (refPeriodData) {
        query = query
          .eq('periods.period_number', refPeriodData.period_number)
          .eq('periods.start_time', refPeriodData.start_time)
      }
    }

    if (classId) {
      query = query.eq('periods.class_id', classId)
    }

    const { data: records, error } = await query

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    if (!records?.length && !holidays.size) {
      return NextResponse.json(
        { error: 'No attendance records found for the selected scope' },
        { status: 404 }
      )
    }

    // Resolve human names for marked_by
    const markerIds = Array.from(
      new Set((records ?? []).map(r => r.marked_by).filter(Boolean))
    )
    const markerMap = new Map<string, string>()
    if (markerIds.length > 0) {
      const { data: markerProfiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', markerIds)
      for (const p of markerProfiles || []) {
        markerMap.set(p.id, p.full_name)
      }
    }

    // Map records to a unified row shape (removed Subject and Instructor, added Marked By)
    const rows: AttendanceRow[] = (records ?? []).map(r => {
      const period = r.periods as any
      const student = r.students as any
      const cls = period?.classes as any
      const markerName = markerMap.get(r.marked_by) || (r.marked_by ? 'Staff' : 'System')
      return {
        date: period?.date || '',
        className: cls?.class_name || '',
        periodTime: `${period?.start_time?.slice(0, 5)} - ${period?.end_time?.slice(0, 5)}`,
        periodType: period?.period_type || '',
        studentName: student?.name || '',
        rollNumber: student?.roll_number || '',
        status: r.status,
        markedBy: markerName,
        remark: r.remark || '',
        markedAt: r.marked_at ? new Date(r.marked_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
      }
    })

    // Check if this is a pivot export (date range + specific period slot)
    const isPivot = Boolean(dateFrom && dateTo && rangePeriodId)

    // Build scope description + sheet tab name
    const scopeParts: string[] = []
    const firstPeriod = records?.[0]?.periods as any
    if (periodId) {
      scopeParts.push(`${firstPeriod?.date} · P${firstPeriod?.period_number} (${firstPeriod?.start_time?.slice(0, 5)}–${firstPeriod?.end_time?.slice(0, 5)})`)
    } else if (date) {
      scopeParts.push(`${date}`)
    } else if (dateFrom && dateTo) {
      let rangeLabel = `${dateFrom} to ${dateTo}`
      if (refPeriodData) {
        const subj = refPeriodData.subjects?.subject_name ? ` ${refPeriodData.subjects.subject_name}` : ''
        rangeLabel += ` · P${refPeriodData.period_number}${subj} (${refPeriodData.start_time?.slice(0, 5)}–${refPeriodData.end_time?.slice(0, 5)})`
      }
      scopeParts.push(rangeLabel)
    }
    if (classId) {
      const { data: cls } = await supabase.from('classes').select('class_name').eq('id', classId).single()
      if (cls) scopeParts.push((cls as any).class_name)
    }
    const scopeDesc = scopeParts.join(', ') || 'All records'

    if (!isPivot) {
      for (const [date, label] of holidays) rows.push({
        date, status: 'Holiday', remark: label === 'Holiday' ? '' : label.slice('Holiday · '.length),
        className: '', periodTime: '', periodType: '', studentName: '', rollNumber: '', markedBy: '', markedAt: '',
      })
      if (holidays.size) rows.sort((a, b) => a.date.localeCompare(b.date))
    }

    // ── Google Sheets export ───────────────────────────────────────────────
    // ── CSV export (default) ───────────────────────────────────────────────
    if (isPivot) {
      // Build pivot CSV: rows = students, columns = dates
      const dateSet = new Set([...rows.map(r => r.date), ...holidays.keys()])
      const dates = Array.from(dateSet).sort()

      const studentMap = new Map<string, { name: string; roll: string; className: string; periodTime: string }>()
      for (const r of rows) {
        if (!studentMap.has(r.rollNumber)) {
          studentMap.set(r.rollNumber, {
            name: r.studentName,
            roll: r.rollNumber,
            className: r.className,
            periodTime: r.periodTime,
          })
        }
      }

      const students = Array.from(studentMap.values()).sort((a, b) => {
        const na = parseInt(a.roll, 10)
        const nb = parseInt(b.roll, 10)
        return isNaN(na) || isNaN(nb) ? a.roll.localeCompare(b.roll) : na - nb
      })

      const statusMap = new Map<string, Map<string, string>>()
      for (const r of rows) {
        if (!statusMap.has(r.rollNumber)) statusMap.set(r.rollNumber, new Map())
        statusMap.get(r.rollNumber)!.set(r.date, r.status)
      }

      const fmtDate = (d: string) => {
        const dt = new Date(d + 'T00:00:00')
        return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
      }

      const pivotHeaders = [
        'Roll No', 'Student Name', 'Class', 'Period',
        ...dates.map(d => holidays.has(d) ? d + ' · ' + holidays.get(d) : fmtDate(d)),
        'Present', 'Absent', 'Attendance %',
      ]

      const pivotRows = students.map((s) => {
        const byDate = statusMap.get(s.roll) || new Map()
        const dateCells = dates.map((d) => byDate.get(d) || '—')
        const presentCount = dateCells.filter((c) => c === 'Present').length
        const absentCount = dateCells.filter((c) => c === 'Absent').length
        const total = presentCount + absentCount
        const pct = total > 0 ? `${Math.round((presentCount / total) * 100)}%` : '—'
        return [s.roll, s.name, s.className, s.periodTime, ...dateCells, presentCount, absentCount, pct]
      })

      const csv = [pivotHeaders, ...pivotRows]
        .map((row) => row.map((cell: any) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n')

      const filename = `attendance_${dateFrom}_to_${dateTo}_P${refPeriodData?.period_number || 'slot'}.csv`

      // Log CSV export
      const { error: logErr } = await supabase.from('export_logs').insert({
        scope_description: scopeDesc,
        google_sheet_url: null,
        exported_by: user.id,
      } as any)
      if (logErr) {
        console.warn('Could not insert CSV export log:', logErr.message)
      }

      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      })
    }

    // Standard linear CSV export
    const csvHeaders = [
      'Date', 'Class', 'Period Time', 'Period Type',
      'Student Name', 'Roll Number', 'Status', 'Marked By', 'Remark', 'Marked At',
    ]

    const csvRows = rows.map((r) => [
      r.date, r.className, r.periodTime, r.periodType,
      r.studentName, r.rollNumber, r.status, r.markedBy, r.remark, r.markedAt,
    ])

    const csv = Papa.unparse([csvHeaders, ...csvRows], { quotes: true, escapeFormulae: true })

    const filename = periodId
      ? `attendance_${firstPeriod?.date}_${firstPeriod?.classes?.class_name?.replace(/\s+/g, '_') || 'period'}.csv`
      : `attendance_export_${Date.now()}.csv`

    // Log CSV export
    const { error: logErr } = await supabase.from('export_logs').insert({
      scope_description: scopeDesc,
      google_sheet_url: null,
      exported_by: user.id,
    } as any)
    if (logErr) {
      console.warn('Could not insert CSV export log:', logErr.message)
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (err) {
    console.error('Export error:', err)
    return NextResponse.json({ error: 'Export failed' }, { status: 500 })
  }
}
