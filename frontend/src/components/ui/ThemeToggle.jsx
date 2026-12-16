'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'
import { FaMoon, FaSun } from 'react-icons/fa'
import { THEME_KEY } from '@/constants/theme'

// The theme lives on <html data-theme>; the inline script in app/layout.js sets it before first paint.
const subscribe = (onChange) => {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}
const isDark = () => document.documentElement.dataset.theme === 'dark'
const apply = (theme) => {
  document.documentElement.dataset.theme = theme
}

export default function ThemeToggle({ className = '' }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false)

  // React's dev remount can drop attributes it does not manage from <html>; put the choice back.
  useLayoutEffect(() => {
    let saved = null
    try {
      saved = localStorage.getItem(THEME_KEY)
    } catch {}
    apply(saved || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  }, [])

  const toggle = () => {
    const next = dark ? 'light' : 'dark'
    apply(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {}
  }

  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      className={`flex h-9 w-9 items-center justify-center text-muted transition-colors hover:bg-ink/5 hover:text-ink ${className}`}
    >
      {dark ? <FaSun /> : <FaMoon />}
    </button>
  )
}
