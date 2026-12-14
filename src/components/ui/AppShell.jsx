import { forwardRef } from 'react'
import { cn } from './cn'

const AppShell = forwardRef(function AppShell({ as: Element = 'div', className, children, ...props }, ref) {
  return <Element ref={ref} className={cn('ui-app-shell', className)} data-ui-shell="" {...props}>{children}</Element>
})

export default AppShell
