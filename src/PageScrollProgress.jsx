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
  const header = document.querySelector('.storefront-page .storefront-header, .app-shell .topbar')
  if (!header) return 0

  const position = getComputedStyle(header).position
  if (position !== 'sticky' && position !== 'fixed') {
    return scroller.scrollTop === 0
      ? Math.max(0, Math.round(header.getBoundingClientRect().bottom) + 8)
      : 0
  }

  return Math.max(0, Math.round(header.getBoundingClientRect().bottom) + 8)
}

export default function PageScrollProgress() {
  const progressRef = useRef(null)
  const frameRef = useRef(0)

  useEffect(() => {
    function updateProgress() {
      window.cancelAnimationFrame(frameRef.current)
      frameRef.current = window.requestAnimationFrame(() => {
        const progressBar = progressRef.current
        if (!progressBar) return

        const scroller = getPageScroller()
        const scrollableDistance = scroller.scrollHeight - scroller.clientHeight
        const progress = scrollableDistance > 0
          ? Math.min(1, Math.max(0, scroller.scrollTop / scrollableDistance))
          : 0

        progressBar.style.setProperty('--page-scroll-progress', progress)
        progressBar.style.top = `${getHeaderOffset(scroller)}px`
      })
    }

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
    updateProgress()

    return () => {
      document.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
      observer?.disconnect()
      window.cancelAnimationFrame(frameRef.current)
    }
  }, [])

  return <div ref={progressRef} className="page-scroll-progress" aria-hidden="true">
    <span />
  </div>
}
