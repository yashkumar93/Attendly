'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import type { AnalyticsReport } from '@/app/actions/analytics'
import { attendanceRate, DECLINE_POINTS } from '@/lib/attendance-analytics'
import { StudentRecord } from './StudentRecord'
import styles from './analytics.module.css'

type Data<V> = Extract<AnalyticsReport, { view: V }>['data']
const percent = (value: number | null) => value === null ? '—' : value.toLocaleString('en-GB', {maximumFractionDigits: 1}) + '%'
const count = (n: number) => n.toLocaleString('en-GB')
const dateFormat = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata'})
const clockFormat = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute:'2-digit', timeZone:'Asia/Kolkata'})
const day = (stamp: string) => dateFormat.format(new Date(stamp))
const minutes = (delay: number | null) => delay === null ? '—' : Math.abs(delay).toLocaleString('en-GB', {maximumFractionDigits: 1}) + (delay < 0 ? ' min early' : ' min')

function Table<T>({title, columns, rows, cells, empty, rowKey}: {
  title: string; columns: string[]; rows: T[]; cells: (row: T) => ReactNode[]; empty: string; rowKey: (row: T) => string | number
}) {
  const [index, setIndex] = useState(0)
  const size = 20
  const last = Math.max(0, Math.ceil(rows.length / size) - 1)
  const page = Math.min(index, last)
  if (!rows.length) return <p className={styles.empty}>{empty}</p>
  return <div>
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={title}>
      <table className={styles.table}><caption className="sr-only">{title}</caption>
        <thead><tr>{columns.map(col => <th key={col} scope="col">{col}</th>)}</tr></thead>
        <tbody>{rows.slice(page*size, (page+1)*size).map(row =>
          <tr key={rowKey(row)}>{cells(row).map((cell,i) => <td key={columns[i]}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
    {last > 0 && <div className={styles.pager}><span aria-live="polite">{page*size+1}–{Math.min((page+1)*size,rows.length)} of {count(rows.length)}</span>
      <button disabled={!page} onClick={() => setIndex(page-1)}>Previous</button>
      <button disabled={page === last} onClick={() => setIndex(page+1)}>Next</button></div>}
  </div>
}

function person(name: string, roll: string) {
  return <span className={styles.person}>{name}<small>{roll}</small></span>
}

function studentLink(student: {id: number; name: string; roll_number: string}) {
  return <Link className={styles.studentLink} href={'?view=student&id=' + student.id} prefetch={false}>
    {person(student.name, student.roll_number)}
  </Link>
}

function Individual({data}: {data: Data<'student'>}) {
  const [query, setQuery] = useState('')
  if (data.student) return <StudentRecord student={data.student} marks={data.marks} />
  if (data.requested) return <p className={styles.notice}>This student is unavailable. <Link href="?view=student">Choose another student</Link></p>
  const search = query.trim().toLowerCase()
  const matches = data.roster.filter(s => [s.name, s.roll_number, s.classes?.class_name]
    .some(field => field?.toLowerCase().includes(search)))
    .sort((a,b) => a.name.localeCompare(b.name))
  return <section className={styles.section}>
    <h2>Find a student</h2>
    <label className={styles.search}>Name, roll number or class
      <input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search students" />
    </label>
    <Table key={search} title="Student records" columns={['Student', 'Class']} rows={matches} rowKey={s => s.id}
      empty={search ? 'No matches. Try a different name, roll number or class.' : 'No students are visible in this register.'}
      cells={s => [studentLink(s), s.classes?.class_name ?? '—']} />
  </section>
}

function Students({rows}: {rows: Data<'students'>}) {
  const [cutoffInput,setCutoff] = useState('75')
  const [filter,setFilter] = useState('below')
  const cutoff = cutoffInput === '' ? 75 : Number(cutoffInput)
  const below = rows.filter(r => r.total && 100*r.present < cutoff*r.total)
  const streaks = rows.filter(r => r.streak > 0).sort((a,b) => b.streak-a.streak)
  const declining = rows.filter(r => r.drop !== null && r.drop + 1e-9 >= DECLINE_POINTS).sort((a,b) => b.drop! - a.drop!)
  const filters = [
    {id:'below', label:'Below cut-off', list:below}, {id:'streak', label:'Absence streaks', list:streaks},
    {id:'decline', label:'Recent declines', list:declining}, {id:'all', label:'All students', list:rows},
  ]
  const current = filters.find(item => item.id === filter)!
  return <section className={styles.section}>
    <div className={styles.heading}><div><h2>Student attendance</h2><p>Each mark counts as one period. Students with no marks have no attendance percentage yet.</p></div>
      <label className={styles.cutoff}>Cut-off (%)<input type="number" min={0} max={100} step={1} value={cutoffInput}
        onChange={e => {const value=e.target.value; if (value === '' || (Number.isInteger(+value) && +value >= 0 && +value <= 100)) setCutoff(value)}}
        onBlur={() => {if (!cutoffInput) setCutoff('75')}} /></label>
    </div>
    <div className={styles.filters} aria-label="Student groups">{filters.map(item => <button key={item.id}
      aria-pressed={item.id===filter} onClick={() => setFilter(item.id)}>{item.label} <span>{count(item.list.length)}</span></button>)}</div>
    <p className={styles.note}>{filter === 'decline'
      ? 'Students whose last 14 calendar days are at least 10 percentage points below their overall rate. Both recent and earlier marks are required.'
      : filter === 'streak' ? 'Consecutive absences at the end of each student’s marked periods, longest streak first.'
      : 'The 75% target shows how many consecutive periods to attend to recover, or how many can be missed while staying at or above 75%.'}</p>
    <Table key={filter + cutoff} title={current.label} columns={['Student','Present / marked','Attendance','75% target','Absence streak','Last 14 days','Change vs overall']}
      rows={current.list} rowKey={r=>r.id} empty={filter==='all'?'No students are visible in this register.':'No students match this group.'}
      cells={r=>[studentLink(r),r.present+' / '+r.total,percent(r.rate),
        r.recovery ? (r.recovery.attend ? 'Attend next ' : 'Can miss ') + r.recovery.count : '—', r.streak,
        <span key="recent">{percent(r.recent)}<small>{r.recentPresent} / {r.recentTotal} marks</small></span>,
        r.drop === null ? '—' : (r.drop > 0 ? '−' : r.drop < 0 ? '+' : '') + Math.abs(r.drop).toFixed(1)+' pp']}/>
  </section>
}

function Rates({title, rows, format}: {title:string; rows:Data<'patterns'>['weekdays'];format?:(s:string)=>string}) {
  return <section className={styles.rates}><h3>{title}</h3>
    {rows.length ? <ul>{rows.map(row => {
      const rate = attendanceRate(row.present,row.total)
      return <li key={row.label}><div><strong>{format ? format(row.label) : row.label}</strong><span>{percent(rate)}</span></div>
        <div className={styles.track} aria-hidden="true"><i style={{width:(rate ?? 0)+'%'}} /></div>
        <small>{count(row.present)} / {count(row.total)} marks</small></li>
    })}</ul> : <p>No marks recorded.</p>}
  </section>
}

function Patterns({data}: {data:Data<'patterns'>}) {
  const [lunch,setLunch]=useState(false)
  const afterLunch = data.mixed.filter(r=>r.afterLunch)
  return <div className={styles.sections}>
    <section className={styles.section}><h2>Partial-day absence</h2>
      <p>Student-days with both present and absent marks. The after-lunch group was present before lunch, absent in period 5, and absent in every later marked period that day.</p>
      <div className={styles.filters}><button aria-pressed={!lunch} onClick={()=>setLunch(false)}>All partial days <span>{count(data.mixed.length)}</span></button>
        <button aria-pressed={lunch} onClick={()=>setLunch(true)}>Absent from period 5 <span>{count(afterLunch.length)}</span></button></div>
      <p className={styles.note}>The sequence shows marked periods only. P means present and A means absent.</p>
      <Table key={String(lunch)} title="Partial-day student records" columns={['Date','Student','Period sequence']} rows={lunch ? afterLunch : data.mixed}
        rowKey={r=>r.date+'/'+r.studentId} empty="No student-days match this pattern." cells={r=>[day(r.date),person(r.name,r.roll),
          <div key="sequence" className={styles.sequence}>{r.marks.map((m,i)=><span key={i} data-absent={!m.present}
            aria-label={(m.slot ? 'Period '+m.slot : m.time)+(m.present ? ' present':' absent')}>{m.slot ?? m.time} {m.present?'P':'A'}</span>)}</div>]}/>
    </section>
    <section className={styles.section}><h2>Attendance by time slot</h2><p>Present student marks divided by all present and absent marks in each group.</p>
      <div className={styles.charts}><Rates title="Weekday" rows={data.weekdays}/><Rates title="Period" rows={data.periods} format={s=>s==='Unnumbered'?s:'Period '+s}/>
        <Rates title="Month" rows={data.months} format={s=>new Date(s+'-01').toLocaleDateString('en-GB',{month:'short', year:'numeric',timeZone:'UTC'})}/></div>
    </section>
  </div>
}

function Quality({data}: {data:Data<'quality'>}) {
  return <div className={styles.sections}>
    <section className={styles.section}><h2>Marking coverage</h2><p>Includes scheduled periods that have ended in India time. A period counts as marked once it has an attendance record.</p>
      <dl className={styles.summary}><div><dt>Past periods marked</dt><dd>{percent(attendanceRate(data.marked,data.past))}</dd><small>{count(data.marked)} of {count(data.past)} periods</small></div>
        <div><dt>Median marking delay</dt><dd>{minutes(data.medianDelay)}</dd><small>Period start to each student’s original mark</small></div></dl>
      <Table title="Marking by period" columns={['Date','Class','Period','Start (IST)','Status','Delay to first mark']} rows={data.periods} rowKey={r=>r.id} empty="No scheduled periods have ended yet."
        cells={r=>[day(r.date),r.className,r.slot ?? 'Unnumbered',r.time,r.marked?'Marked':'Unmarked',minutes(r.delay)]}/>
    </section>
    <section className={styles.section}><h2>Attendance corrections</h2><p>History entries with a previous status count as edits, including remark updates. One record can have several edits.</p>
      <dl className={styles.summary}><div><dt>Logged edits</dt><dd>{count(data.edits)}</dd><small>{data.totalRecords ? (100*data.edits/data.totalRecords).toFixed(1) : '—'} edits per 100 attendance records</small></div>
        <div><dt>Records edited</dt><dd>{percent(attendanceRate(data.editedRecords,data.totalRecords))}</dd><small>{count(data.editedRecords)} of {count(data.totalRecords)} records</small></div></dl>
      <Table title="Corrections by staff and date" columns={['Edit date','Changed by','Logged edits','Last edit (IST)']} rows={data.changes} rowKey={r=>r.key}
        empty="No corrections are logged for these records." cells={r=>[day(r.date),r.staff,r.count,clockFormat.format(new Date(r.latest))]}/>
    </section>
  </div>
}

function Wheel({data}: {data:Data<'wheel'>}) {
  return <div className={styles.sections}>
    <section className={styles.section}><h2>Wheel outcomes</h2>
      <p>{count(data.total)} saved spins after undo operations. {data.students.length > 0 && (data.total/data.students.length).toFixed(1)+' picks per listed student on average.'} {data.total < 2 * data.students.length ? 'With so few picks per student, it is too early to compare individual participation.' : 'Pick counts alone cannot establish individual participation.'}</p>
      <Table title="Outcome mix" columns={['Outcome','Spins','Share of spins']} rows={data.outcomes} rowKey={r=>r.label} empty="No outcomes recorded."
        cells={r=>[r.label,count(r.count),percent(attendanceRate(r.count,data.total))]}/>
    </section>
    <section className={styles.section}><h2>Picks per student</h2><p>All listed students, including those with zero picks, in alphabetical order.</p>
      <Table title="Student pick counts" columns={['Student','Picks']} rows={data.students} rowKey={r=>r.id} empty="No students are visible in this register."
        cells={r=>[person(r.name,r.roll_number),r.picks]}/>
    </section>
  </div>
}

export function ReportContent({report}: {report:AnalyticsReport}) {
  switch(report.view) {
    case 'students': return <Students rows={report.data}/>
    case 'student': return <Individual data={report.data}/>
    case 'patterns': return <Patterns data={report.data}/>
    case 'quality': return <Quality data={report.data}/>
    case 'wheel': return <Wheel data={report.data}/>
  }
}
