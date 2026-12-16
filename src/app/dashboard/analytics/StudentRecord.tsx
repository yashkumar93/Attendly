'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import type { AnalyticsReport } from '@/app/actions/analytics'
import { attendanceRate } from '@/lib/attendance-analytics'
import styles from './analytics.module.css'

type RecordData = Extract<AnalyticsReport, { view: 'student' }>['data']
type Marks = RecordData['marks']
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function shiftMonth(month: string, offset: number) {
  const first = new Date(month + '-01')
  first.setUTCMonth(first.getUTCMonth() + offset)
  return first.toISOString().slice(0, 7)
}

function presentCount(marks: Marks) {
  return marks.filter(m => m.status === 'Present').length
}

function DayDetails({ date, marks }: { date: string; marks: Marks }) {
  return <section className={styles.dayDetails} aria-live="polite">
    <h3>{fullDate.format(new Date(date))}</h3>
    <p>{presentCount(marks)} of {marks.length} periods attended</p>
    <ul>{marks.map(m => <li key={m.id}>
      <div className={styles.periodTitle}>
        <strong>{m.slot != null ? 'Period ' + m.slot : 'Session'}</strong>
        <span data-state={m.status}>{m.status}</span>
      </div>
      <div>{m.subject || 'Unassigned subject'}</div>
      <small>{m.start} – {m.end} IST</small>
      {m.remark && <p>{m.remark}</p>}
    </li>)}</ul>
  </section>
}

function AttendanceMonth({ month, marks }: { month: string; marks: Marks }) {
  const [chosen, setChosen] = useState('')
  const details = useRef<HTMLDivElement>(null)
  const days = new Map<string, Marks>()
  for (const mark of marks) {
    const list = days.get(mark.date) ?? []
    list.push(mark)
    days.set(mark.date, list)
  }
  const selected = chosen || marks[0]?.date
  const present = presentCount(marks)
  const rate = attendanceRate(present, marks.length)
  const first = new Date(month + '-01')
  const offset = (first.getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  function selectDay(date: string) {
    setChosen(date)
    // On narrow screens the details follow the calendar, often below the fold.
    const panel = details.current
    if (panel && panel.getBoundingClientRect().top > window.innerHeight - 150) {
      panel.scrollIntoView({ block: 'center' })
    }
  }
  return <>
    <dl className={styles.monthStats} aria-live="polite">
      <div><dt>Attendance</dt><dd>{rate === null ? '—' : rate.toLocaleString('en-GB', {maximumFractionDigits: 1}) + '%'}</dd></div>
      <div><dt>Marked periods</dt><dd>{marks.length}</dd></div>
      <div><dt>Present</dt><dd>{present}</dd></div>
      <div><dt>Absent</dt><dd>{marks.length - present}</dd></div>
    </dl>
    <div className={styles.monthLayout}>
      <section aria-label={monthLabel.format(first)}>
        <div className={styles.calendar}>
          {weekdays.map(day => <span key={day} className={styles.weekday}>{day}</span>)}
          {offset > 0 && <span aria-hidden="true" className={styles.outside} style={{gridColumn: 'span ' + offset}} />}
          {Array.from({length}, (_, i) => {
            const date = month + '-' + String(i + 1).padStart(2, '0')
            const daily = days.get(date)
            if (!daily) return <span className={styles.date} key={date}>{i+1}</span>
            const attended = presentCount(daily)
            const state = attended === daily.length ? 'Present' : attended ? 'Partial' : 'Absent'
            return <button className={styles.date} key={date} onClick={() => selectDay(date)}
              aria-label={fullDate.format(new Date(date)) + ', attended ' + attended + ' of ' + daily.length + ' periods'}
              aria-pressed={date === selected}>
              {i+1}<span data-state={state}>{attended}/{daily.length}</span>
            </button>
          })}
          {(offset + length) % 7 !== 0 && <span aria-hidden="true" className={styles.outside} style={{gridColumnEnd: -1, gridColumnStart: (offset + length) % 7 + 1}} />}
        </div>
        <p className={styles.calendarKey}>Each fraction shows periods attended out of periods marked. Select a marked date for details.</p>
      </section>
      {selected ? <div ref={details}><DayDetails date={selected} marks={days.get(selected)!} /></div> :
        <p className={styles.empty}>No attendance marked in {monthLabel.format(first)}. Choose another month.</p>}
    </div>
  </>
}

export function StudentRecord({student, marks}: {
  student: NonNullable<RecordData['student']>; marks: Marks
}) {
  // The server returns the most recent day first, with its periods in time order.
  const latest = marks[0]?.date.slice(0, 7)
  const earliest = marks[marks.length - 1]?.date.slice(0, 7)
  const [month, setMonth] = useState(latest)
  return <section className={styles.section}>
    <div className={styles.recordHeader}>
      <div>
        <h2>{student.name}</h2>
        <p>Roll {student.roll_number}{student.classes && ' · ' + student.classes.class_name}
          <Link href="?view=student" className={styles.studentLink}>Change student</Link>
        </p>
      </div>
      {month && <div className={styles.monthPicker}>
        <button aria-label="Previous month" disabled={month <= earliest} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <input type="month" aria-label="Attendance month" value={month} min={earliest} max={latest}
          onChange={e => {
            const value = e.target.value
            if (value >= earliest && value <= latest && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) setMonth(value)
          }} />
        <button aria-label="Next month" disabled={month >= latest} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>}
    </div>
    {month ? <AttendanceMonth key={month} month={month} marks={marks.filter(m => m.date.startsWith(month))} /> :
      <p className={styles.empty}>No attendance has been marked for this student yet.</p>}
  </section>
}
