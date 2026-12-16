import { useId } from 'react'

const colors = {
  overview: ['#54ffdd', '#0ac3ad', '#008276'],
  home: ['#5effe1', '#00c3a6', '#007f7e'],
  support: ['#60fff2', '#248bff', '#5c36ee'],
  clients: ['#8aeaff', '#2989ff', '#5541df'],
  business: ['#9edfff', '#5492ff', '#334ac2'],
  team: ['#ffc4fd', '#cf68f5', '#7541d5'],
  layers: ['#ffdf62', '#ff9239', '#ea543a'],
  bell: ['#fff47c', '#ffbe19', '#e27313'],
  approve: ['#bbff77', '#19d18b', '#028060'],
  tasks: ['#90eeff', '#369cff', '#3b44e8'],
  files: ['#e3c3ff', '#a189ff', '#6354d4'],
  more: ['#a9c6ff', '#7583a6', '#526181'],
  wallet: ['#ffd42f', '#ff7808', '#dc4614'],
  document: ['#4eeaff', '#4578ff', '#5930eb'],
  folder: ['#c1a6ff', '#9965ff', '#5437db'],
  calendar: ['#ff969f', '#ff476e', '#d42368'],
  chat: ['#74ffd9', '#11ca97', '#008375'],
  settings: ['#58eeff', '#17b5fc', '#315bdf'],
  spark: ['#fff48e', '#ffae19', '#f45c00'],
  chart: ['#c2ff67', '#4adf67', '#00a786'],
} as const

export type Artwork = keyof typeof colors

export function Illustration({ kind, className = 'size-9 sm:size-10' }: { kind: Artwork; className?: string }) {
  const id = useId()
  const [light, mid, deep] = colors[kind]
  const face = `url(#${id})`
  const accent = '#ffed89'
  return (
    <svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true" className={`studio-art shrink-0 ${className}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2=".55" y2="1">
          <stop stopColor={light} /><stop offset=".65" stopColor={mid} /><stop offset="1" stopColor={deep} />
        </linearGradient>
      </defs>
      {kind === 'overview' && <>
        <rect x="4" y="4" width="18" height="22" rx="5" fill={face}/>
        <rect x="26" y="4" width="18" height="13" rx="5" fill={light}/>
        <rect x="4" y="30" width="18" height="14" rx="5" fill={deep}/>
        <rect x="26" y="21" width="18" height="23" rx="5" fill={face}/>
      </>}
      {kind === 'home' && <>
        <path d="M5 23L24 7 43 23V38Q43 44 37 44H11Q5 44 5 38Z" fill={face}/>
        <path d="M4 22L24 5 44 22" stroke={light} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M19 44V33a5 5 0 0 1 10 0V44Z" fill="#eefbff"/>
      </>}
      {kind === 'support' && <>
        <path d="M6 26V21a18 18 0 1 1 36 0v7" fill="none" stroke={face} strokeWidth="6"/>
        <path d="M41 29Q41 42 26 41" fill="none" stroke={mid} strokeWidth="5" strokeLinecap="round"/>
        <rect x="2" y="20" width="13" height="17" rx="6" fill={face}/>
        <rect x="33" y="20" width="13" height="17" rx="6" fill={face}/>
        <rect x="19" y="37" width="12" height="8" rx="4" fill={light}/>
      </>}
      {kind === 'clients' && <>
        <circle cx="33" cy="16" r="8" fill={deep}/>
        <path d="M23 39Q21 26 33 26T46 39Z" fill={mid}/>
        <circle cx="17" cy="13" r="10" fill={face}/>
        <path d="M2 38Q3 26 17 26T32 38Q32 42 28 42H6Q2 42 2 38Z" fill={face}/>
      </>}
      {kind === 'business' && <>
        <rect x="26" y="16" width="18" height="27" rx="4" fill={deep}/>
        <rect x="5" y="4" width="26" height="39" rx="5" fill={face}/>
        <path d="M13 14h10M13 22h10M37 24h.5M37 32h.5" stroke="white" strokeWidth="4" strokeLinecap="round"/>
        <path d="M14 43V32h8v11Z" fill={deep}/>
      </>}
      {kind === 'team' && <>
        <rect x="6" y="8" width="36" height="37" rx="7" fill={face}/>
        <rect x="18" y="2" width="12" height="11" rx="4" fill={accent}/>
        <circle cx="24" cy="22" r="6" fill="white"/>
        <path d="M13 38Q14 30 24 30T35 38Z" fill="#fff"/>
      </>}
      {kind === 'layers' && <>
        <path d="M2 33L24 22 46 33 24 45Z" fill={deep}/>
        <path d="M2 24L24 13 46 24 24 36Z" fill={mid}/>
        <path d="M2 15L24 3 46 15 24 27Z" fill={face}/>
        <path d="M8 14L24 6 40 14 24 21Z" fill="#fff" opacity=".24"/>
      </>}
      {kind === 'bell' && <>
        <circle cx="24" cy="40" r="6" fill={deep}/>
        <circle cx="24" cy="7" r="5" fill={mid}/>
        <path d="M9 22a15 15 0 0 1 30 0Q39 28 44 33Q46 38 39 38H9Q2 38 4 33Q9 28 9 22" fill={face}/>
        <path d="M16 23Q16 16 22 15" stroke="#fff" opacity=".8" strokeWidth="4" strokeLinecap="round" fill="none"/>
      </>}
      {kind === 'approve' && <>
        <path d="M24 3L43 10V23Q43 38 24 46Q5 38 5 23V10Z" fill={face}/>
        <path d="M14 24l7 7 13-15" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      </>}
      {kind === 'tasks' && <>
        <rect x="6" y="6" width="36" height="39" rx="7" fill={face}/>
        <rect x="16" y="2" width="16" height="10" rx="4" fill={accent}/>
        <path d="M13 22l3 3 5-6m-8 14 3 3 5-6M27 22h7m-7 11h7" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      </>}
      {kind === 'files' && <>
        <rect x="5" y="9" width="29" height="35" rx="5" fill={deep} transform="rotate(-8 20 26)"/>
        <rect x="13" y="4" width="29" height="35" rx="5" fill={face}/>
        <path d="M20 14h15M20 21h15M20 28h9" stroke="white" strokeWidth="3" strokeLinecap="round"/>
      </>}
      {kind === 'more' && <>
        <circle cx="9" cy="24" r="6" fill={face}/><circle cx="24" cy="24" r="6" fill={face}/><circle cx="39" cy="24" r="6" fill={face}/>
      </>}
      {kind === 'folder' && <>
        <path fill={deep} d="M3 12Q3 7 8 7H18L24 13H39Q44 13 44 18V36Q44 41 39 41H8Q3 41 3 36Z"/>
        <rect x="8" y="14" width="31" height="21" rx="3" fill="#dcdcff" transform="rotate(-6 24 24)" />
        <path d="M4 21Q4 18 9 18H42Q47 18 46 23L43 37Q42 41 38 41H8Q4 41 4 37Z" fill={face}/>
        <path stroke="white" strokeWidth="3" strokeLinecap="round" d="M28 25h10"/>
      </>}
      {kind === 'document' && <>
        <rect x="4" y="9" width="30" height="35" rx="6" fill={deep} transform="rotate(-8 20 26)" />
        <rect x="10" y="4" width="31" height="36" rx="5" fill={face}/>
        <path d="M17 13H34M17 20H28" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
        <path d="M22 36L24 30L40 16Q43 14 46 19L30 34Z" fill={accent}/>
      </>}
      {kind === 'calendar' && <>
        <rect x="4" y="9" width="40" height="34" rx="8" fill={face}/>
        <path d="M5 20H43" stroke={deep} strokeWidth="2"/>
        <path d="M15 5V13M33 5V13M15 28H17M24 28H26M33 28H35M15 35H17M24 35H26" stroke="white" strokeWidth="4" strokeLinecap="round"/>
      </>}
      {kind === 'wallet' && <>
        <path d="M3 19Q2 13 9 12L34 5Q39 4 40 10V33H3Z" fill={deep}/>
        <rect x="10" y="10" width="26" height="14" rx="3" transform="rotate(-14 23 17)" fill={accent}/>
        <rect x="3" y="15" width="41" height="27" rx="6" fill={face}/>
        <rect x="27" y="22" width="19" height="13" rx="6" fill={accent}/><circle cx="34" cy="28.5" r="3" fill={deep}/>
      </>}
      {kind === 'chat' && <>
        <path d="M45 27Q45 34 40 38L41 44L31 40A16 14 0 1 1 45 27" fill={deep}/>
        <path d="M3 21A19 16 0 1 1 22 37L16 36L6 41L8 32Q3 28 3 21" fill={face}/>
        <path d="M13 21h.5M22 21h.5M31 21h.5" stroke="white" strokeLinecap="round" strokeWidth="5"/>
      </>}
      {kind === 'settings' && <>
        <rect x="4" y="5" width="40" height="38" rx="10" fill={face} />
        <path d="M12 17H36M12 31H36" stroke="white" strokeWidth="3" strokeLinecap="round" />
        <circle cx="19" cy="17" r="5" fill={accent} /><circle cx="30" cy="31" r="5" fill={accent} />
      </>}
      {kind === 'spark' && <path d="M19 6Q22 23 37 25Q22 28 19 45Q16 28 2 25Q16 23 19 6M37 1Q39 10 46 11Q39 12 37 21Q35 12 28 11Q35 10 37 1" fill={face}/>}
      {kind === 'chart' && <>
        <rect x="3" y="26" width="11" height="16" rx="4" fill={deep}/>
        <rect x="18" y="16" width="11" height="26" rx="4" fill={mid}/>
        <rect x="33" y="5" width="11" height="37" rx="4" fill={face}/>
      </>}
    </svg>
  )
}
