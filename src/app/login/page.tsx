'use client'

import { useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useSearchParams } from 'next/navigation'
import { RegisterMark } from '@/components/ui/RegisterMark'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import Image from 'next/image'
import styles from './login.module.css'

function TimeoutNotification() {
  const searchParams = useSearchParams()
  const isTimeout = searchParams.get('timeout') === 'true'

  if (!isTimeout) return null

  return (
    <div role="status" aria-live="polite" className="mb-5 px-3.5 py-3 rounded-lg bg-warning-light border border-warning/30 text-warning-foreground text-xs animate-fade-in flex items-start gap-2.5 shadow-sm">
      <svg className="w-4 h-4 flex-shrink-0 text-warning mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
      </svg>
      <div>
        <p className="font-semibold text-ink">Session Expired</p>
        <p className="text-muted mt-0.5 leading-relaxed">
          You were automatically logged out due to 30 minutes of inactivity. Please sign in to resume.
        </p>
      </div>
    </div>
  )
}

function LoginFormContent() {
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })

      if (authError) {
        setError(authError.message)
        setLoading(false)
        return
      }

      // Hard navigation guarantees new auth cookies are sent with the request
      // and eliminates stale client router cache, directly landing on dashboard.
      const redirectTo = searchParams.get('redirectTo') || '/dashboard'
      window.location.href = redirectTo
    } catch {
      setError('Unable to sign in. Check your email and password, then try again.')
      setLoading(false)
    }
  }

  const date = new Date()
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  }).format(date)

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.mark}><RegisterMark className="size-6" /></span>
          AttendEase
        </div>
        <span className={styles.portal}>Staff portal</span>
        <div className={styles.date}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7.5 3v4m9-4v4M3 10h18" />
          </svg>
          {dateLabel}
        </div>
        <ThemeToggle variant="surface" className="ml-auto md:ml-3" />
      </header>
      <div className={styles.spread}>
        <div className={styles.cover}>
          <Image src="/attendance-register.webp" fill preload sizes="(max-width: 720px) 100vw, 50vw" alt="" className={styles.photo} />
          <div className={styles.coverCopy}>
            <h2>The attendance<br />register.</h2>
            <p>Class schedules, roll calls, and reports<br className={styles.break} /> in one place.</p>
          </div>
        </div>
        <section className={styles.signIn} aria-labelledby="sign-in-title">
          <div className={styles.formColumn}>
            <h1 id="sign-in-title">Welcome back.</h1>
            <p className={styles.intro}>Sign in to your staff account to open the register.</p>
            <TimeoutNotification />
            {error && <p role="alert" id="login-error-message" className={styles.error}>{error}</p>}
            <form onSubmit={handleLogin} className={styles.form}>
              <div>
                <label htmlFor="email">Email address</label>
                <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@institution.edu" autoComplete="username" required
                  aria-invalid={!!error} aria-describedby={error ? 'login-error-message' : undefined} />
              </div>
              <div>
                <label htmlFor="password">Password</label>
                <div className={styles.password}>
                  <input id="password" type={showPassword ? 'text' : 'password'} value={password}
                    onChange={e => setPassword(e.target.value)} placeholder="Enter your password"
                    autoComplete="current-password" required aria-invalid={!!error}
                    aria-describedby={error ? 'login-error-message' : undefined} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="2.8" />
                      {showPassword && <path d="m3 3 18 18" />}
                    </svg>
                  </button>
                </div>
              </div>
              <button className={styles.submit} type="submit" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <aside className={styles.help}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="12" r="9" /><path d="M9.5 9.2a2.6 2.6 0 0 1 5.1.7c0 2-2.6 2.1-2.6 4.1m0 2v1" />
              </svg>
              <div><strong>Need access?</strong><p>Contact your institution’s administrator for an account.</p></div>
            </aside>
          </div>
        </section>
      </div>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[100dvh] flex items-center justify-center bg-canvas">
        <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      </div>
    }>
      <LoginFormContent />
    </Suspense>
  )
}
