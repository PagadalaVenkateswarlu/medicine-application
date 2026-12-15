import { useEffect, useRef } from 'react'
import { cn } from './cn'

export default function ModernSubTabs({
  tabs,
  value,
  onChange,
  label,
  className,
}) {
  const refs = useRef({})

  useEffect(() => {
    refs.current[value]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])

  function handleKeyDown(event, index) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    onChange(tabs[nextIndex].id)
    refs.current[tabs[nextIndex].id]?.focus()
  }

  return (
    <nav
      className={cn('ui-modern-subtabs', className)}
      role="tablist"
      aria-label={label}
    >
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(node) => { refs.current[tab.id] = node }}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          aria-controls={tab.controls}
          tabIndex={value === tab.id ? 0 : -1}
          className={value === tab.id ? 'is-active' : ''}
          onClick={() => onChange(tab.id)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          <span>{tab.label}</span>
          {tab.count !== undefined && <b>{tab.count}</b>}
        </button>
      ))}
    </nav>
  )
}
