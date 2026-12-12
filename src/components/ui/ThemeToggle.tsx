'use client'

import { useTheme } from './ThemeProvider'

interface ThemeToggleProps {
  /**
   * - 'sidebar': full-width row toggle styled for the dark sidebar
   * - 'topbar': compact icon button for the mobile dark top bar
   * - 'surface': pill button styled for light/dark canvas headers (e.g. login)
   */
  variant?: 'sidebar' | 'topbar' | 'surface'
  className?: string
}

function SunIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.75} stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
    </svg>
  )
}

function MoonIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.75} stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
    </svg>
  )
}

export function ThemeToggle({ variant = 'surface', className = '' }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode'

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        role="switch"
        aria-checked={isDark}
        aria-label={label}
        title={label}
        className={`flex items-center justify-between w-full px-3 py-2 rounded transition-colors duration-120 hover:bg-white/6 cursor-pointer ${className}`}
        style={{ color: 'rgba(255,255,255,0.85)', fontSize: '13px', letterSpacing: '-0.01em' }}
      >
        <span className="flex items-center gap-3">
          {/* CSS dark: classes avoid any SSR/hydration icon flicker */}
          <span className="hidden dark:inline-flex text-amber-300">
            <SunIcon className="w-4 h-4" />
          </span>
          <span className="inline-flex dark:hidden text-blue-200">
            <MoonIcon className="w-4 h-4" />
          </span>
          <span className="hidden dark:inline">Light mode</span>
          <span className="inline dark:hidden">Dark mode</span>
        </span>
        <span
          aria-hidden="true"
          className="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-150 bg-white/20 dark:bg-blue-500/80"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-white shadow transition-transform duration-150 translate-x-0.5 dark:translate-x-3.5" />
        </span>
      </button>
    )
  }

  if (variant === 'topbar') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        className={`p-1.5 rounded-full transition-colors hover:bg-white/10 cursor-pointer ${className}`}
        style={{ color: 'rgba(255,255,255,0.9)' }}
      >
        <span className="hidden dark:inline-flex text-amber-300">
          <SunIcon className="w-4 h-4" />
        </span>
        <span className="inline-flex dark:hidden">
          <MoonIcon className="w-4 h-4" />
        </span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-hairline bg-canvas-parchment text-ink text-xs font-medium hover:border-ink/30 transition-colors cursor-pointer ${className}`}
    >
      <span className="hidden dark:inline-flex text-amber-400">
        <SunIcon className="w-3.5 h-3.5" />
      </span>
      <span className="inline-flex dark:hidden text-primary">
        <MoonIcon className="w-3.5 h-3.5" />
      </span>
      <span className="hidden dark:inline">Light</span>
      <span className="inline dark:hidden">Dark</span>
    </button>
  )
}
