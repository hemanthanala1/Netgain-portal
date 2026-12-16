'use client'

import { useTheme } from 'next-themes'
import { Moon, Sun } from '@/components/ui/icons'
import styles from '../../app/portal-landing.module.css'

export function LandingThemeToggle() {
  const { setTheme, resolvedTheme } = useTheme()

  return (
    <button className={styles.theme} type="button" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label="Toggle light or dark theme" title="Toggle theme">
      <Moon size={17} className={styles.moon} aria-hidden="true" />
      <Sun size={17} className={styles.sun} aria-hidden="true" />
    </button>
  )
}
