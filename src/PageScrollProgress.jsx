import { useEffect, useRef } from 'react'
import './PageScrollProgress.css'

function getPageScroller() {
  const workspaceScroller = document.querySelector('.app-shell .main-panel')
  if (workspaceScroller) {
    const overflowY = getComputedStyle(workspaceScroller).overflowY
    if (
      (overflowY === 'auto' || overflowY === 'scroll')
      && workspaceScroller.scrollHeight > workspaceScroller.clientHeight
    ) {
      return workspaceScroller
    }
  }

  return document.scrollingElement || document.documentElement
}

function getHeaderOffset(scroller) {
  const header = Array.from(document.querySelectorAll(
    '.unified-consumer-header, .unified-mobile-header, .storefront-page .storefront-header, .app-shell .topbar',
  )).find((candidate) => {
    const style = getComputedStyle(candidate)
    return style.display !== 'none' && candidate.getBoundingClientRect().height > 0
  })

  let headerBottom = 0
  let headerOffset = 0
  if (header) {
    const position = getComputedStyle(header).position
    headerBottom = Math.round(header.getBoundingClientRect().bottom)
    headerOffset = position === 'sticky' || position === 'fixed'
      ? Math.max(0, headerBottom + 2)
      : scroller.scrollTop === 0 ? Math.max(0, headerBottom + 2) : 0

    const homeRow = document.querySelector('.storefront-page .storefront-header-home-row')
    if (homeRow) {
      const homeRowBounds = homeRow.getBoundingClientRect()
      if (homeRowBounds.bottom > headerBottom && homeRowBounds.top < window.innerHeight) {
        headerOffset = Math.max(headerOffset, Math.round(homeRowBounds.bottom) + 2)
      }
    }
  }

  const tabOffset = Array.from(document.querySelectorAll(
    'nav[aria-label="Customer destinations"], .storefront-destination-nav',
  )).reduce((offset, candidate) => {
    const style = getComputedStyle(candidate)
    const bounds = candidate.getBoundingClientRect()
    const isTopNavigation = bounds.top <= headerBottom + 120
      && bounds.top < window.innerHeight
      && bounds.bottom > headerOffset
    return style.display !== 'none' && style.position === 'sticky' && bounds.height > 0 && isTopNavigation
      ? Math.max(offset, Math.round(bounds.bottom) + 2)
      : offset
  }, headerOffset)

  return Math.max(headerOffset, tabOffset)
}

export default function PageScrollProgress() {
  const progressRef = useRef(null)
  const frameRef = useRef(0)

  useEffect(() => {
    function updateProgress() {
      const progressBar = progressRef.current
      if (!progressBar) return

      const scroller = getPageScroller()
      progressBar.style.setProperty('--page-scroll-progress-top', `${getHeaderOffset(scroller)}px`)
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = window.requestAnimationFrame(() => {
        const scrollableDistance = scroller.scrollHeight - scroller.clientHeight
        const progress = scrollableDistance > 0
          ? Math.min(1, Math.max(0, scroller.scrollTop / scrollableDistance))
          : 0

        progressBar.style.setProperty('--page-scroll-progress', progress)
      })
    }

    const layoutObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateProgress)

    function handleScroll(event) {
      const target = event.target
      if (
        target === document
        || target === document.documentElement
        || target === document.body
        || target?.classList?.contains('main-panel')
      ) {
        updateProgress()
      }
    }

    document.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress, { passive: true })

    const root = document.getElementById('root')
    const observer = root ? new MutationObserver(updateProgress) : null
    observer?.observe(root, { childList: true, subtree: true })
    layoutObserver?.observe(root || document.body)
    updateProgress()

    return () => {
      document.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
      observer?.disconnect()
      layoutObserver?.disconnect()
      window.cancelAnimationFrame(frameRef.current)
    }
  }, [])

  return <div ref={progressRef} className="page-scroll-progress" aria-hidden="true">
    <span />
  </div>
}
