'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FaChevronDown, FaCheck, FaSearch, FaTimes } from 'react-icons/fa'

// Long lists (cities, countries) are cut off until the search narrows them.
const MAX_SHOWN = 200

// The app's only dropdown. The menu is rendered on <body> with fixed positioning,
// so tables and other scrolling boxes cannot clip it.
export default function Select({
  label,
  options = [],
  value,
  onChange,
  placeholder = 'Select...',
  searchable = false,
  error,
  disabled = false,
  required = false,
  clearable = false, // shows an ✕ that sets the value back to '' (unselected)
  size = 'md', // 'sm' for table cells and toolbars
  ariaLabel,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [pos, setPos] = useState(null)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)

  const place = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom
    const up = below < 280 && r.top > below
    setPos({
      left: r.left,
      minWidth: r.width,
      maxHeight: Math.max(160, Math.min(320, (up ? r.top : below) - 12)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    })
  }, [])

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => {
      if (!rootRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) close()
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  // keep a wide menu inside the window
  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!open || !menu || !pos) return
    const overflow = pos.left + menu.offsetWidth - (window.innerWidth - 8)
    menu.style.left = `${Math.max(8, pos.left - Math.max(0, overflow))}px`
  }, [open, pos, query])

  const selected = options.find((o) => o.value === value)
  const filtered = searchable && query
    ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()))
    : options
  const small = size === 'sm'

  const choose = (v) => {
    onChange(v)
    close()
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      {label && (
        <label className="mb-1.5 block text-xs font-medium text-muted">
          {label}
          {required && <span className="ml-0.5 text-rust">*</span>}
        </label>
      )}
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            if (open) return close()
            place()
            setOpen(true)
          }}
          className={`flex w-full items-center justify-between gap-2 border bg-card text-left text-sm transition-colors focus:outline-none focus:ring-1 focus:ring-rust disabled:cursor-not-allowed disabled:bg-paper disabled:text-muted/60 ${
            small ? 'py-1.5 pl-2' : 'py-2.5 pl-3.5'
          } ${clearable && selected && !disabled ? 'pr-14' : small ? 'pr-2' : 'pr-3.5'} ${error ? 'border-brick' : 'border-ink/30 hover:border-ink/55'}`}
        >
          <span className={`min-w-0 truncate ${selected ? 'text-ink' : 'text-muted'}`} title={selected?.label}>
            {selected ? selected.label : placeholder}
          </span>
          <FaChevronDown className={`shrink-0 text-[10px] text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {clearable && selected && !disabled && (
          <button
            type="button"
            aria-label="Clear selection"
            title="Clear selection"
            onClick={() => choose('')}
            className="absolute right-8 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-muted transition-colors hover:text-brick"
          >
            <FaTimes className="text-[10px]" />
          </button>
        )}
      </div>

      {open && !disabled && pos && createPortal(
        <div
          ref={menuRef}
          data-select-menu
          style={{ position: 'fixed', zIndex: 60, maxWidth: 'min(26rem, calc(100vw - 16px))', ...pos }}
          className="flex flex-col overflow-hidden rounded-lg border border-line bg-card shadow-lg"
        >
          {searchable && (
            <div className="border-b border-ink/20 p-2">
              <div className="relative">
                <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-muted" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter picks the first match instead of submitting the surrounding form
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    if (filtered[0]) choose(filtered[0].value)
                  }}
                  placeholder="Search..."
                  className="w-full border border-ink/25 bg-paper py-1.5 pl-8 pr-2 text-sm focus:outline-none focus:ring-1 focus:ring-rust"
                />
              </div>
            </div>
          )}
          <div role="listbox" className="min-h-0 overflow-y-auto py-1">
            {filtered.length === 0 && <div className="px-3.5 py-2 text-sm text-muted">No options found</div>}
            {filtered.slice(0, MAX_SHOWN).map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => choose(o.value)}
                className={`flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-sm transition-colors hover:bg-rust/10 ${
                  o.value === value ? 'font-semibold text-rust' : 'text-ink'
                }`}
              >
                <span className="min-w-0 break-words">{o.label}</span>
                {o.value === value && <FaCheck className="shrink-0 text-[10px]" />}
              </button>
            ))}
            {filtered.length > MAX_SHOWN && (
              <div className="px-3.5 py-2 text-xs text-muted">{filtered.length - MAX_SHOWN} more — type to narrow the list</div>
            )}
          </div>
        </div>,
        document.body
      )}
      {error && <p className="mt-1 font-mono text-xs text-brick">{error}</p>}
    </div>
  )
}
