import Link from 'next/link'
import styles from './overview.module.css'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { ensureDailyPeriods } from '@/app/actions/auto-schedule'

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Auto-create today's periods if they don't exist yet (fire-and-forget to avoid blocking render)
  ensureDailyPeriods().catch((e) => {
    console.error('Auto-schedule fallback failed:', e)
  })

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!profile) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="card max-w-md p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-accent-amber/15 text-accent-amber flex items-center justify-center mx-auto mb-4 border border-accent-amber/30">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-ink mb-2">Profile not found</h2>
          <p className="text-sm text-muted mb-6">
            Your account ({user.email}) is authenticated, but does not have a linked profile record. Please ensure your Supabase database migrations and seed scripts have run.
          </p>
          <a href="/login" className="btn btn-primary w-full">
            Back to Sign In
          </a>
        </div>
      </div>
    )
  }

  const p = profile

  // Fetch summary stats
  const today = new Date().toISOString().split('T')[0]

  // BN-11: Fire all three count queries concurrently with Promise.all.
  // Previously these were three sequential awaits (3 serial DB round-trips).
  // Now they run in parallel, reducing dashboard load time by ~2 RTT.
  const [
    { count: totalStudents },
    { count: totalInstructors },
    { count: todayPeriods },
  ] = await Promise.all([
    supabase
      .from('students')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active'),
    supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'instructor')
      .eq('is_active', true),
    supabase
      .from('periods')
      .select('*', { count: 'exact', head: true })
      .eq('date', today),
  ])

  const isAdmin = p.role === 'admin'

  const attendanceUrl = isAdmin ? '/dashboard/admin/attendance' : '/dashboard/instructor/attendance'
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(today))
  const stats = [
    { label: 'Scheduled periods today', value: todayPeriods },
    ...(isAdmin ? [
      { label: 'Active students', value: totalStudents },
      { label: 'Active instructors', value: totalInstructors },
    ] : []),
  ]

  return (
    <div className={styles.overview}>
      <header className={styles.cover}>
        <div className={styles.coverCopy}>
          <time dateTime={today}>{dateLabel}</time>
          <h1>Today’s register</h1>
          <p>Welcome back, {p.full_name}.</p>
          <Link href={attendanceUrl} className={styles.mark}>Mark attendance</Link>
        </div>
      </header>
      <div className={styles.columns}>
        <section>
          <h2>Daily summary</h2>
          <dl className={styles.summary}>
            {stats.map(stat => (
              <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value ?? '—'}</dd></div>
            ))}
          </dl>
        </section>
        <section>
          <h2>Register tools</h2>
          <div className={styles.tools}>
            <Link href={attendanceUrl}>
              <span><strong>Attendance overview</strong><small>Review attendance by class and period.</small></span>
              <span aria-hidden="true">›</span>
            </Link>
            <Link href="/dashboard/export">
              <span><strong>Export attendance</strong><small>Download a CSV or send records to Google Sheets.</small></span>
              <span aria-hidden="true">›</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
