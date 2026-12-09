const categoryPalettes = {
  allergy: ['#f2a94b', '#fff4df'],
  anaemia: ['#d95d62', '#fff0f0'],
  brain: ['#9a70ad', '#f7effa'],
  baby: ['#e7a47e', '#fff3ec'],
  bone: ['#c18a56', '#f8efe2'],
  cancer: ['#d979a1', '#fff0f6'],
  diabetes: ['#468f9e', '#eaf7f8'],
  device: ['#388a88', '#e8f7f5'],
  digestive: ['#d98a50', '#fff2e8'],
  eye: ['#507eaa', '#edf5ff'],
  fever: ['#de795e', '#fff0eb'],
  fertility: ['#a779bd', '#f7effb'],
  heart: ['#d85c69', '#fff0f1'],
  'health-package': ['#44856b', '#eaf6ed'],
  hiv: ['#c85965', '#fff0f1'],
  hormones: ['#9270b5', '#f5effb'],
  immunity: ['#5287a2', '#edf7fb'],
  kidney: ['#b86879', '#fff0f3'],
  liver: ['#bb8050', '#fbf2e8'],
  lungs: ['#d87982', '#fff0f2'],
  'pain-relief': ['#d3894f', '#fff4e8'],
  pregnancy: ['#b276a5', '#fbf0f8'],
  prostate: ['#648ca6', '#eff6fa'],
  'skin-care': ['#d5916f', '#fff2ea'],
  thyroid: ['#558c9e', '#ebf7fa'],
  vitamins: ['#8c9d4e', '#f4f7e8'],
}

function getCategoryGlyph(kind) {
  switch (kind) {
    case 'allergy':
      return <><circle cx="32" cy="31" r="5" fill="#f2a94b" /><path d="M32 13v9m0 18v10M14 31h9m18 0h9M19 18l7 7m12 12 7 7m0-26-7 7m-12 12-7 7" stroke="#d88a32" strokeWidth="4" /><circle cx="32" cy="31" r="15" fill="none" stroke="#d88a32" strokeDasharray="2 5" strokeWidth="2" /></>
    case 'anaemia':
      return <><path d="M32 12c-7 10-14 17-14 25a14 14 0 0 0 28 0c0-8-7-15-14-25Z" fill="#df7377" /><path d="M25 38a7 7 0 0 0 7 7" fill="none" stroke="#fff" strokeLinecap="round" strokeWidth="3" /><circle cx="45" cy="19" r="5" fill="#f3a5a2" /></>
    case 'baby':
      return <><circle cx="32" cy="27" r="14" fill="#f0bd9e" /><path d="M17 51c2-9 7-14 15-14s13 5 15 14" fill="#5f9b89" /><path d="M26 27h.1m12 0h.1M28 33c2 2 6 2 8 0" fill="none" stroke="#875948" strokeLinecap="round" strokeWidth="2.5" /><path d="M23 15c3-7 15-8 20 1" fill="none" stroke="#7e5d55" strokeLinecap="round" strokeWidth="3" /></>
    case 'brain':
      return <><path d="M31 17c-4-7-13-5-13 3-7 0-10 9-5 14-5 7 0 15 8 13 2 7 10 8 13 2 4 6 12 4 13-2 8 2 13-6 8-13 5-5 2-14-5-14 1-8-8-11-15-3Z" fill="#d7b2e2" stroke="#9a70ad" strokeWidth="2.5" /><path d="M32 18v30m-10-23c4 0 6 3 6 6m14-6c-4 0-6 3-6 6m-15 6c4 0 7 2 7 6m13-6c-4 0-7 2-7 6" fill="none" stroke="#9a70ad" strokeLinecap="round" strokeWidth="2.5" /></>
    case 'bone':
      return <><path d="M18 22a6 6 0 1 1 8-8l13 13a6 6 0 1 1 8 8 6 6 0 1 1-8 8L26 30a6 6 0 1 1-8-8Z" fill="#f0d7b6" stroke="#bd8958" strokeLinejoin="round" strokeWidth="3" /><path d="m27 28 9 9" stroke="#bd8958" strokeLinecap="round" strokeWidth="2" /></>
    case 'cancer':
    case 'hiv':
      return <><path d="M25 14c-8 0-12 7-8 14l12 20 5-3-11-19c-2-4 0-7 4-7h4v-5h-6Z" fill="#df82a4" /><path d="M39 14c8 0 12 7 8 14L35 48l-5-3 11-19c2-4 0-7-4-7h-4v-5h6Z" fill="#c95f88" /><circle cx="32" cy="15" r="5" fill="#f1aac4" /></>
    case 'diabetes':
      return <><rect x="17" y="13" width="30" height="39" rx="7" fill="#fff" stroke="#468f9e" strokeWidth="3" /><rect x="23" y="20" width="18" height="11" rx="2" fill="#d9f0ef" /><path d="M26 26h3m4 0h4" stroke="#468f9e" strokeLinecap="round" strokeWidth="2" /><path d="M32 35c-3 4-5 6-5 9a5 5 0 0 0 10 0c0-3-2-5-5-9Z" fill="#e57273" /></>
    case 'device':
      return <><rect x="11" y="14" width="42" height="30" rx="5" fill="#fff" stroke="#388a88" strokeWidth="3" /><path d="M18 30h7l4-8 6 16 4-8h7" fill="none" stroke="#4aa991" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" /><path d="M27 50h10m-5-6v6" stroke="#388a88" strokeLinecap="round" strokeWidth="3" /></>
    case 'digestive':
      return <><path d="M29 13v10c0 3-2 4-6 4-5 0-8 5-7 12 1 8 7 11 15 10 12-1 18-8 16-18-1-6-5-8-10-7-3 1-5-1-5-4v-7" fill="#eca968" stroke="#c57a42" strokeLinejoin="round" strokeWidth="3" /><path d="M24 37c3 3 8 4 14 1" fill="none" stroke="#fff2df" strokeLinecap="round" strokeWidth="3" /></>
    case 'eye':
      return <><path d="M10 32s8-13 22-13 22 13 22 13-8 13-22 13S10 32 10 32Z" fill="#fff" stroke="#507eaa" strokeLinejoin="round" strokeWidth="3" /><circle cx="32" cy="32" r="8" fill="#6ba6c8" /><circle cx="32" cy="32" r="4" fill="#345879" /><circle cx="35" cy="29" r="2" fill="#fff" /></>
    case 'fever':
      return <><rect x="27" y="13" width="10" height="29" rx="5" fill="#fff" stroke="#de795e" strokeWidth="3" /><circle cx="32" cy="46" r="9" fill="#e87563" /><path d="M32 24v19m8-18h6m-6 8h4" stroke="#de795e" strokeLinecap="round" strokeWidth="3" /></>
    case 'fertility':
      return <><circle cx="32" cy="32" r="18" fill="#fff" stroke="#a779bd" strokeWidth="3" /><circle cx="32" cy="32" r="8" fill="#d9b7e5" /><circle cx="18" cy="18" r="3" fill="#a779bd" /><circle cx="46" cy="21" r="3" fill="#c49bd5" /><circle cx="46" cy="43" r="3" fill="#a779bd" /><circle cx="18" cy="44" r="3" fill="#c49bd5" /></>
    case 'heart':
      return <><path d="M32 49 15 33c-9-10 5-23 15-12l2 3 2-3c10-11 24 2 15 12L32 49Z" fill="#df747c" /><path d="M19 32h8l4-7 5 15 4-8h6" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" /></>
    case 'immunity':
      return <><path d="M32 11 49 18v12c0 11-7 18-17 23-10-5-17-12-17-23V18l17-7Z" fill="#fff" stroke="#5287a2" strokeLinejoin="round" strokeWidth="3" /><path d="m24 32 6 6 11-13" fill="none" stroke="#56a78c" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" /></>
    case 'kidney':
      return <><path d="M27 15c-9-5-16 3-16 13 0 12 7 21 15 18 5-2 6-8 6-14V23c0-4-2-7-5-8Zm10 0c9-5 16 3 16 13 0 12-7 21-15 18-5-2-6-8-6-14V23c0-4 2-7 5-8Z" fill="#d38b96" stroke="#ae6371" strokeWidth="2.5" /><path d="M32 27v18" stroke="#fff3f4" strokeLinecap="round" strokeWidth="3" /></>
    case 'liver':
      return <><path d="M13 30c1-10 10-15 22-14 8 1 13 5 17 10-2 12-9 21-20 21-8 0-12-4-19-3-2-4-2-9 0-14Z" fill="#d59762" stroke="#b87746" strokeLinejoin="round" strokeWidth="3" /><path d="M31 19c-1 9-1 17 3 25" fill="none" stroke="#f8dfc7" strokeLinecap="round" strokeWidth="2.5" /></>
    case 'lungs':
    case 'tuberculosis':
      return <><path d="M30 18v15m4-15v15" stroke="#b85e69" strokeLinecap="round" strokeWidth="4" /><path d="M28 27c-7-7-9-3-12 3-3 7-5 16 1 19 6 2 12-3 12-11V27Zm8 0c7-7 9-3 12 3 3 7 5 16-1 19-6 2-12-3-12-11V27Z" fill="#ed9ba0" stroke="#cb6f79" strokeLinejoin="round" strokeWidth="2.5" /><path d="M32 32 24 39m8-7 8 7" stroke="#b85e69" strokeLinecap="round" strokeWidth="2" /></>
    case 'hormones':
      return <><path d="m20 20 12 12 12-12M32 32v16M20 20l-5-5m29 5 5-5" fill="none" stroke="#9270b5" strokeLinecap="round" strokeWidth="3" /><circle cx="20" cy="20" r="7" fill="#c5a6df" /><circle cx="44" cy="20" r="7" fill="#a783c6" /><circle cx="32" cy="32" r="7" fill="#d5bee6" /><circle cx="32" cy="48" r="7" fill="#a783c6" /></>
    case 'pregnancy':
      return <><circle cx="32" cy="17" r="7" fill="#d6a0c8" /><path d="M28 27c-6 2-8 8-6 13l4 10h10l-2-10c8-2 11-8 6-13-3-3-8-3-12 0Z" fill="#c38ab3" /><circle cx="38" cy="38" r="6" fill="#f3d9ec" /><path d="M27 50h15" stroke="#9e6692" strokeLinecap="round" strokeWidth="3" /></>
    case 'prostate':
      return <><path d="M22 18c-6 6-6 22 0 28m20-28c6 6 6 22 0 28" fill="none" stroke="#648ca6" strokeLinecap="round" strokeWidth="4" /><path d="M25 29c4-5 10-5 14 0 4 6 0 13-7 16-7-3-11-10-7-16Z" fill="#91b8cb" stroke="#648ca6" strokeWidth="2.5" /><path d="M32 19v9" stroke="#648ca6" strokeLinecap="round" strokeWidth="3" /></>
    case 'thyroid':
      return <><path d="M31 27c-5-9-17-9-18 0-1 7 5 12 14 11 0 7 3 11 5 11s5-4 5-11c9 1 15-4 14-11-1-9-13-9-18 0l-1 2-1-2Z" fill="#76b4bb" stroke="#4d8e98" strokeLinejoin="round" strokeWidth="2.5" /><path d="M32 29v15" stroke="#eaf7fa" strokeLinecap="round" strokeWidth="2.5" /></>
    case 'vitamins':
      return <><g transform="rotate(-38 32 32)"><rect x="18" y="23" width="28" height="18" rx="9" fill="#fff" stroke="#839748" strokeWidth="3" /><path d="M32 24v16" stroke="#839748" strokeWidth="3" /><path d="M21 32a6 6 0 0 1 6-6h5v12h-5a6 6 0 0 1-6-6Z" fill="#c7d975" /></g><circle cx="47" cy="17" r="4" fill="#b6c66a" /></>
    case 'pain-relief':
      return <><path d="m35 11-16 22h12l-3 20 17-26H33l2-16Z" fill="#e8a34e" stroke="#c97b35" strokeLinejoin="round" strokeWidth="2.5" /><circle cx="32" cy="32" r="26" fill="none" stroke="#e9bd86" strokeDasharray="2 5" strokeWidth="2" /></>
    case 'skin-care':
      return <><rect x="21" y="21" width="22" height="30" rx="6" fill="#fff" stroke="#d5916f" strokeWidth="3" /><path d="M27 21v-6h10v6m-8 13h6" fill="none" stroke="#d5916f" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" /><path d="m45 13 1.5 4.5L51 19l-4.5 1.5L45 25l-1.5-4.5L39 19l4.5-1.5L45 13Z" fill="#ebb698" /></>
    case 'health-package':
    default:
      return <><rect x="12" y="21" width="40" height="30" rx="7" fill="#fff" stroke="#44856b" strokeWidth="3" /><path d="M23 21v-4a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v4m-9 7v16m-8-8h16" fill="none" stroke="#44856b" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" /></>
  }
}

export function HealthCategoryIllustration({ kind = 'health-package', className = '' }) {
  const [accent, background] = categoryPalettes[kind] || categoryPalettes['health-package']
  return <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <circle cx="32" cy="32" r="30" fill={background} />
    <g stroke={accent} strokeLinecap="round" strokeLinejoin="round">{getCategoryGlyph(kind)}</g>
  </svg>
}

function getImagingScene(kind) {
  switch (kind) {
    case 'mri':
      return <><ellipse cx="92" cy="65" rx="46" ry="51" fill="#277a7c" /><ellipse cx="92" cy="65" rx="29" ry="37" fill="#e7f4ed" /><ellipse cx="92" cy="65" rx="19" ry="25" fill="#9dd4cd" /><rect x="79" y="84" width="119" height="12" rx="6" fill="#397f82" /><rect x="173" y="72" width="33" height="12" rx="6" fill="#fff" /><circle cx="178" cy="68" r="8" fill="#e7b08d" /><path d="M184 78h28" stroke="#fff" strokeLinecap="round" strokeWidth="5" /></>
    case 'ct':
      return <><rect x="47" y="18" width="91" height="99" rx="40" fill="#5a82af" /><ellipse cx="92" cy="66" rx="27" ry="34" fill="#eef5fb" /><ellipse cx="92" cy="66" rx="16" ry="22" fill="#b3d4e6" /><rect x="82" y="90" width="127" height="11" rx="5.5" fill="#557ca4" /><rect x="184" y="78" width="30" height="12" rx="6" fill="#fff" /><circle cx="190" cy="73" r="7" fill="#edbb9a" /></>
    case 'x-ray':
      return <><rect x="37" y="15" width="93" height="97" rx="11" fill="#fff" /><rect x="44" y="22" width="79" height="82" rx="7" fill="#c9e5e8" /><path d="M82 34v46m0-35-16 8m16-8 16 8m-16 4-14 17m14-17 14 17m-14-5-11 22m11-22 11 22" fill="none" stroke="#5395a2" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" /><path d="M150 31h54v51h-54z" fill="#4d91a0" /><path d="M158 42h37m-37 10h28m-28 10h34" stroke="#d5f1ed" strokeLinecap="round" strokeWidth="4" /><path d="M77 115h50" stroke="#52949a" strokeLinecap="round" strokeWidth="5" /></>
    case 'ultrasound':
      return <><rect x="42" y="17" width="91" height="60" rx="8" fill="#3f7e89" /><rect x="50" y="25" width="75" height="43" rx="4" fill="#c7e9df" /><path d="M57 48c11-15 22 15 34 0s18 2 27-6" fill="none" stroke="#5baca4" strokeLinecap="round" strokeWidth="4" /><path d="M81 78v15m-18 0h37" stroke="#3f7e89" strokeLinecap="round" strokeWidth="5" /><path d="M162 37c-8 8-6 20 2 24l9-10-7-17Z" fill="#edb790" /><path d="M167 57c-4 18 10 22 22 21" fill="none" stroke="#4f8990" strokeLinecap="round" strokeWidth="4" /><rect x="185" y="77" width="42" height="9" rx="4.5" fill="#fff" /></>
    case 'mammography':
      return <><path d="M96 18h43v13h-43z" fill="#d47882" /><path d="M110 31v21h-9v-9h-22v57h70V52h-22V31z" fill="#fff" stroke="#c46b78" strokeLinejoin="round" strokeWidth="4" /><rect x="108" y="52" width="31" height="23" rx="8" fill="#e9b5b5" /><rect x="52" y="92" width="134" height="10" rx="5" fill="#c46b78" /><path d="M75 102v10m91-10v10" stroke="#c46b78" strokeLinecap="round" strokeWidth="5" /><circle cx="202" cy="37" r="19" fill="#fae8ec" /><path d="M202 26v22m-11-11h22" stroke="#cf7180" strokeLinecap="round" strokeWidth="4" /></>
    case 'tmt':
      return <><rect x="38" y="20" width="69" height="42" rx="7" fill="#fff" /><path d="M47 42h11l6-11 9 22 7-14h17" fill="none" stroke="#50a58d" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" /><path d="M69 64 53 94h136" fill="none" stroke="#528b93" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" /><path d="M84 91 73 108m93-14 14 14" stroke="#528b93" strokeLinecap="round" strokeWidth="5" /><circle cx="143" cy="32" r="9" fill="#e9ae88" /><path d="m138 44-13 22 18 8m-5-29 17 13 16-2" fill="none" stroke="#527c8c" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" /></>
    default:
      return <><circle cx="92" cy="65" r="44" fill="#e7f4ed" /><path d="M50 65h84m-42-42v84" stroke="#44856b" strokeLinecap="round" strokeWidth="8" /></>
  }
}

export function DiagnosticServiceArtwork({ kind, className = '' }) {
  const backdrops = {
    mri: '#e9f5ee',
    ct: '#edf3fc',
    'x-ray': '#eaf6f7',
    ultrasound: '#eaf7f2',
    mammography: '#fbf0f3',
    tmt: '#eef7f2',
  }
  return <svg className={className} viewBox="0 0 250 130" aria-hidden="true" focusable="false">
    <rect width="250" height="130" rx="16" fill={backdrops[kind] || '#eaf6ed'} />
    <circle cx="218" cy="24" r="6" fill="#fff" opacity=".8" />
    <circle cx="26" cy="104" r="11" fill="#fff" opacity=".65" />
    {getImagingScene(kind)}
  </svg>
}
