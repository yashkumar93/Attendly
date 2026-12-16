import Link from 'next/link'
import { Suspense } from 'react'
import { loadReport, type ReportName } from '@/app/actions/analytics'
import { ReportContent } from './ReportContent'
import styles from './analytics.module.css'

const reports: { id: ReportName; name: string }[] = [
  { id: 'students', name: 'Students' }, { id: 'student', name: 'Student record' },
  { id: 'patterns', name: 'Time patterns' },
  { id: 'quality', name: 'Marking and audit' }, { id: 'wheel', name: 'Fortune Wheel' },
]

async function Report({ view, studentId }: { view: ReportName; studentId?: number }) {
  let result
  try {
    result = await loadReport(view, studentId)
  } catch (error) {
    console.error('Analytics report could not load', view, error instanceof Error ? error.message : 'Unknown error')
    return <div className={styles.notice} role="alert">This report could not load. <a href={'?view=' + view + (studentId ? '&id=' + studentId : '')}>Try again</a></div>
  }
  return <ReportContent report={result} />
}

export default async function AnalyticsPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[]; id?: string | string[] }>
}) {
  const { view, id } = await searchParams
  const selected = reports.find(r => r.id === view)?.id ?? 'students'
  const studentId = selected === 'student' && typeof id === 'string' && /^[1-9]\d*$/.test(id) &&
    Number.isSafeInteger(Number(id)) ? Number(id) : undefined
  return <div className={styles.page}>
    <header><h1 className="register-heading">Attendance analytics</h1></header>
    <nav className={styles.nav} aria-label="Analytics reports">
      {reports.map(r => <Link key={r.id} href={'?view=' + r.id} aria-current={selected === r.id ? 'page' : undefined} prefetch={false}>{r.name}</Link>)}
    </nav>
    <Suspense key={selected + (studentId ?? '')} fallback={<p role="status" className={styles.notice}>Loading report…</p>}>
      <Report view={selected} studentId={studentId} />
    </Suspense>
  </div>
}
