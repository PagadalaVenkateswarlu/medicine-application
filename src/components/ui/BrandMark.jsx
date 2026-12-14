import { cn } from './cn'

export default function BrandMark({ className, decorative = false }) {
  return (
    <svg
      className={cn('brand-mark', className)}
      viewBox="0 0 48 48"
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Venkateswara Medical Store'}
      aria-hidden={decorative ? 'true' : undefined}
      focusable="false"
    >
      <path d="M24 3.5 40 9.7v11.8c0 10.2-6.1 18.1-16 23-9.9-4.9-16-12.8-16-23V9.7l16-6.2Z" fill="url(#brand-mark-fill)" />
      <path d="M24 3.5 40 9.7v11.8c0 10.2-6.1 18.1-16 23-9.9-4.9-16-12.8-16-23V9.7l16-6.2Z" stroke="white" strokeOpacity=".7" strokeWidth="1.5" />
      <path d="M21.2 13.2h5.6v7.1h7.1v5.6h-7.1V33h-5.6v-7.1h-7.1v-5.6h7.1v-7.1Z" fill="white" />
      <path d="M12.9 35.1c3.1-3.1 5.2-3.1 8.3 0s5.2 3.1 8.3 0 5.2-3.1 8.3 0" stroke="#A7F3D0" strokeLinecap="round" strokeWidth="1.8" />
      <defs>
        <linearGradient id="brand-mark-fill" x1="8" y1="5" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0F766E" />
          <stop offset="1" stopColor="#10B981" />
        </linearGradient>
      </defs>
    </svg>
  )
}
