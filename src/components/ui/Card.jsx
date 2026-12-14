import { forwardRef } from 'react'
import { cn } from './cn'

const Card = forwardRef(function Card({ as: Element = 'section', className, children, ...props }, ref) {
  return <Element ref={ref} className={cn('ui-card', className)} data-ui-card="" {...props}>{children}</Element>
})

export default Card
