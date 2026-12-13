const palette = {
  teal: '#0F766E',
  mint: '#CCFBF1',
  amber: '#F59E0B',
  slate: '#0F172A',
  white: '#FFFFFF',
  soft: '#F0FDFA',
}

function PillVisionIllustration() {
  return (
    <>
      <rect x="14" y="12" width="68" height="68" rx="14" fill={palette.soft} stroke={palette.teal} strokeWidth="4" />
      <path d="M25 29v-7h12m22 0h12v12m0 22v12H59m-22 0H25V56" fill="none" stroke={palette.teal} strokeLinecap="round" strokeWidth="4" />
      <g transform="rotate(-35 49 47)">
        <rect x="32" y="37" width="34" height="20" rx="10" fill={palette.white} stroke={palette.slate} strokeWidth="3" />
        <path d="M49 38v18" stroke={palette.teal} strokeWidth="3" />
        <path d="M42 38h-3a7 7 0 0 0 0 18h10V38Z" fill={palette.mint} />
      </g>
      <circle cx="73" cy="68" r="13" fill={palette.amber} stroke={palette.white} strokeWidth="4" />
      <path d="m67 68 4 4 8-9" fill="none" stroke={palette.slate} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
    </>
  )
}

function NeighborhoodPharmacyIllustration() {
  return (
    <>
      <path d="m12 38 38-25 38 25v39H12Z" fill={palette.soft} stroke={palette.teal} strokeLinejoin="round" strokeWidth="4" />
      <path d="M25 41h50v36H25Z" fill={palette.white} stroke={palette.teal} strokeWidth="3" />
      <path d="M43 54h14m-7-7v14" stroke={palette.teal} strokeLinecap="round" strokeWidth="4" />
      <path d="M31 77V63a9 9 0 0 1 18 0v14" fill={palette.mint} stroke={palette.teal} strokeWidth="3" />
      <path d="M55 77V63a9 9 0 0 1 18 0v14" fill={palette.mint} stroke={palette.teal} strokeWidth="3" />
      <circle cx="72" cy="25" r="11" fill={palette.amber} />
      <path d="M68 25h8m-4-4v8" stroke={palette.slate} strokeLinecap="round" strokeWidth="2.5" />
    </>
  )
}

function DailyDoseClockIllustration() {
  return (
    <>
      <circle cx="43" cy="47" r="31" fill={palette.white} stroke={palette.teal} strokeWidth="4" />
      <path d="M43 27v21l15 9" fill="none" stroke={palette.slate} strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
      <circle cx="43" cy="47" r="4" fill={palette.amber} />
      <path d="M19 23 14 18m53 5 5-5" stroke={palette.teal} strokeLinecap="round" strokeWidth="3" />
      <rect x="59" y="61" width="28" height="18" rx="9" fill={palette.mint} stroke={palette.slate} strokeWidth="3" transform="rotate(-28 73 70)" />
      <path d="m72 63 8 15" stroke={palette.teal} strokeWidth="3" transform="rotate(-28 73 70)" />
      <path d="M23 78c4 5 10 8 17 9" fill="none" stroke={palette.amber} strokeLinecap="round" strokeWidth="4" />
    </>
  )
}

function CaregiverSosIllustration() {
  return (
    <>
      <path d="M50 12 82 24v24c0 20-13 33-32 42C31 81 18 68 18 48V24Z" fill={palette.mint} stroke={palette.teal} strokeLinejoin="round" strokeWidth="4" />
      <circle cx="39" cy="42" r="9" fill={palette.amber} />
      <circle cx="61" cy="42" r="9" fill={palette.white} stroke={palette.slate} strokeWidth="3" />
      <path d="M25 68c2-9 7-14 14-14s12 5 14 14m1 0c2-8 6-12 12-12s10 4 12 12" fill="none" stroke={palette.slate} strokeLinecap="round" strokeWidth="4" />
      <path d="M50 60s-9-6-9-13c0-6 7-8 9-2 2-6 9-4 9 2 0 7-9 13-9 13Z" fill="#EF4444" stroke={palette.white} strokeWidth="2" />
    </>
  )
}

function LabVaultIllustration() {
  return (
    <>
      <path d="M35 14h30m-25 0v24L24 72a9 9 0 0 0 8 14h36a9 9 0 0 0 8-14L60 38V14" fill={palette.white} stroke={palette.teal} strokeLinejoin="round" strokeWidth="4" />
      <path d="M30 66h40l7 10a6 6 0 0 1-5 8H28a6 6 0 0 1-5-8Z" fill={palette.mint} />
      <circle cx="42" cy="64" r="4" fill={palette.amber} />
      <circle cx="57" cy="73" r="3" fill={palette.teal} />
      <rect x="63" y="25" width="25" height="34" rx="5" fill={palette.soft} stroke={palette.slate} strokeWidth="3" />
      <path d="M69 34h13m-13 7h13m-13 7h8" stroke={palette.teal} strokeLinecap="round" strokeWidth="3" />
    </>
  )
}

function GenericSavingsIllustration() {
  return (
    <>
      <rect x="13" y="20" width="35" height="20" rx="10" fill={palette.mint} stroke={palette.teal} strokeWidth="3" transform="rotate(-28 30 30)" />
      <path d="m30 19 10 18" stroke={palette.slate} strokeWidth="3" transform="rotate(-28 30 30)" />
      <rect x="53" y="21" width="35" height="20" rx="10" fill={palette.white} stroke={palette.slate} strokeWidth="3" transform="rotate(28 70 31)" />
      <path d="m70 20-10 18" stroke={palette.teal} strokeWidth="3" transform="rotate(28 70 31)" />
      <path d="M23 75h14V58H23Zm22 0h14V49H45Zm22 0h14V39H67Z" fill={palette.mint} stroke={palette.teal} strokeLinejoin="round" strokeWidth="3" />
      <path d="m59 31 8-8 6 5 10-13" fill="none" stroke={palette.amber} strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
    </>
  )
}

function BiomarkerChartIllustration() {
  return (
    <>
      <rect x="14" y="13" width="72" height="74" rx="12" fill={palette.soft} stroke={palette.teal} strokeWidth="3" />
      <path d="M27 70h48M27 55h48M27 40h48" stroke="#99F6E4" strokeWidth="2" />
      <path d="m27 65 13-12 11 5 13-19 11 4" fill="none" stroke={palette.teal} strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
      <circle cx="64" cy="39" r="4" fill={palette.amber} />
      <circle cx="75" cy="43" r="4" fill="#F43F5E" />
      <path d="M28 78h44" stroke={palette.slate} strokeLinecap="round" strokeWidth="3" />
    </>
  )
}

function EscrowPaymentIllustration() {
  return (
    <>
      <rect x="16" y="24" width="68" height="49" rx="10" fill={palette.white} stroke={palette.teal} strokeWidth="4" />
      <path d="M18 37h64" stroke={palette.teal} strokeWidth="8" />
      <rect x="26" y="52" width="19" height="11" rx="5.5" fill={palette.mint} />
      <path d="M50 72v8m-11 0h22" stroke={palette.slate} strokeLinecap="round" strokeWidth="4" />
      <circle cx="73" cy="22" r="15" fill={palette.amber} stroke={palette.white} strokeWidth="3" />
      <path d="m66 22 5 5 9-11" fill="none" stroke={palette.slate} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
    </>
  )
}

const illustrations = {
  scanner: PillVisionIllustration,
  pharmacy: NeighborhoodPharmacyIllustration,
  dose: DailyDoseClockIllustration,
  caregiver: CaregiverSosIllustration,
  labs: LabVaultIllustration,
  generics: GenericSavingsIllustration,
  biomarker: BiomarkerChartIllustration,
  payment: EscrowPaymentIllustration,
}

export default function HealthcareIllustration({ kind, className = '', label }) {
  const Illustration = illustrations[kind]
  if (!Illustration) return null

  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    >
      <Illustration />
    </svg>
  )
}
