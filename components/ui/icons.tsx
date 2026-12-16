import { forwardRef, type SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number | string }

// A filled silhouette and independent line details stay legible on small controls.
// Inherit currentColor so disabled, destructive and selected states still work.
function glyph(body: string, lines?: string, solid = false) {
  return forwardRef<SVGSVGElement, IconProps>(function PortalGlyph(
    { size = 24, color = 'currentColor', strokeWidth = 1.9, className = '', children, ...props }, ref
  ) {
    return (
      <svg ref={ref} viewBox="0 0 24 24" width={size} height={size}
        className={`portal-icon ${className}`} fill="none" stroke={color}
        strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden={props['aria-label'] || props['aria-labelledby'] || props.role ? undefined : true}
        {...props}>
        {body && <path d={body} fill={color} fillOpacity={solid ? 1 : 0.17} stroke={solid ? 'none' : undefined} />}
        {lines && <path d={lines} />}
        {children}
      </svg>
    )
  })
}

export type PortalIcon = ReturnType<typeof glyph>

const ring = 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'
const box = 'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Z'
const lens = 'M18.5 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0'
const shield = 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5Z'
const alertMark = 'M12 7v6m0 4h.01'
const bell = 'M5 10a7 7 0 0 1 14 0q0 3 2 6 1 2-2 2H5q-3 0-2-2 2-3 2-6Z'
const page = 'M4 5q0-3 3-3h6l7 7v10q0 3-3 3H7q-3 0-3-3Z'
const fold = 'M13 2v5q0 2 2 2h5'
const folder = 'M2 6q0-2 2-2h6l3 3h7q2 0 2 2v8q0 3-3 3H5q-3 0-3-3Z'
const archive = 'M2 3h20v5H2ZM4 8v11q0 2 2 2h12q2 0 2-2V8Z'
const copy = 'M7 10q0-3 3-3h8q3 0 3 3v8q0 3-3 3h-8q-3 0-3-3Z'
const backPage = 'M3 16V6q0-3 3-3h10'
const user = 'M16 6.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21q0-7 8-7t8 7Z'
const person = 'M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21q0-7 6-7t6 7Z'

// Navigation and controls
export const ArrowLeft = /* @__PURE__ */ glyph('', 'M20 12H4m7-7-7 7 7 7')
export const ArrowRight = /* @__PURE__ */ glyph('', 'M4 12H20m-7-7 7 7-7 7')
export const ArrowUp = /* @__PURE__ */ glyph('', 'M12 20V4m-7 7 7-7 7 7')
export const ArrowDown = /* @__PURE__ */ glyph('', 'M12 4V20m-7-7 7 7 7-7')
export const ArrowUpRight = /* @__PURE__ */ glyph('', 'M5 19 19 5M7 5h12v12')
export const ArrowDownRight = /* @__PURE__ */ glyph('', 'M5 5 19 19M7 19h12V7')
export const ArrowUpDown = /* @__PURE__ */ glyph('', 'M7 20V4L3 8m14-4v16l4-4M7 4l4 4m6 12-4-4')
export const ArrowUpCircle = /* @__PURE__ */ glyph(ring, 'M12 16V8m-4 4 4-4 4 4')
export const ChevronRight = /* @__PURE__ */ glyph('', 'M9 5.5 15.5 12 9 18.5')
export const ChevronDown = /* @__PURE__ */ glyph('', 'M5.5 9 12 15.5 18.5 9')
export const ChevronLeft = /* @__PURE__ */ glyph('', 'M15 5.5 8.5 12 15 18.5')
export const ChevronUp = /* @__PURE__ */ glyph('', 'M5.5 15 12 8.5 18.5 15')
export const ChevronsUpDown = /* @__PURE__ */ glyph('', 'M7.5 9 12 4.5 16.5 9m-9 6 4.5 4.5 4.5-4.5')
export const Plus = /* @__PURE__ */ glyph('', 'M12 4v16M4 12h16')
export const X = /* @__PURE__ */ glyph('', 'M5.5 5.5l13 13m0-13-13 13')
export const Minus = /* @__PURE__ */ glyph('', 'M4 12h16')
export const Menu = /* @__PURE__ */ glyph('', 'M3 5h18M3 12h14M3 19h18')
export const MoreHorizontal = /* @__PURE__ */ glyph('M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0m8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0m8 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0', undefined, true)
export const ExternalLink = /* @__PURE__ */ glyph('', 'M14 3h7v7m0-7L11 13m-2-9H7Q3 4 3 8v9q0 4 4 4h9q4 0 4-4v-2')
export const PanelLeftClose = /* @__PURE__ */ glyph(box, 'M9 3v18M16 9l-3 3 3 3')
export const PanelLeftOpen = /* @__PURE__ */ glyph(box, 'M9 3v18M14 9l3 3-3 3')
export const Move = /* @__PURE__ */ glyph('', 'M12 2v20m-3-17 3-3 3 3m-6 14 3 3 3-3M2 12h20M5 9l-3 3 3 3M19 9l3 3-3 3')
export const Maximize2 = /* @__PURE__ */ glyph('', 'M14 3h7v7m0-7-7 7m-4 4-7 7m0-7v7h7')
export const Minimize2 = /* @__PURE__ */ glyph('', 'M21 3l-7 7m0-7v7h7M3 21l7-7m-7 0h7v7')
export const Expand = /* @__PURE__ */ glyph('', 'M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6')
export const Search = /* @__PURE__ */ glyph(lens, 'M16 16l5 5')
export const ZoomIn = /* @__PURE__ */ glyph(lens, 'M16 16l5 5M7 10.5h7m-3.5-3.5v7')
export const ZoomOut = /* @__PURE__ */ glyph(lens, 'M16 16l5 5M7 10.5h7')
export const Filter = /* @__PURE__ */ glyph('M2.5 5Q2 3 5 3h14q3 0 2.5 2L14 14v5l-4 2v-7Z')
export const ListFilter = /* @__PURE__ */ glyph('', 'M3 5h18M6 12h12M10 19h4')
export const SlidersHorizontal = /* @__PURE__ */ glyph('M11 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0m8 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 'M2 7h3m6 0h11M2 17h11m6 0h3')
export const List = /* @__PURE__ */ glyph('', 'M9 5h12M9 12h12M9 19h12M3 5h.5M3 12h.5M3 19h.5')
export const Grid = /* @__PURE__ */ glyph(box, 'M3 12h18M12 3v18')
export const LayoutGrid = /* @__PURE__ */ glyph('M3 5q0-2 2-2h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2ZM14 5q0-2 2-2h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2ZM3 16q0-2 2-2h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2ZM14 16q0-2 2-2h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2Z')
export const LayoutDashboard = /* @__PURE__ */ glyph('M3 5q0-2 2-2h3q2 0 2 2v6q0 2-2 2H5q-2 0-2-2ZM14 13q0-2 2-2h3q2 0 2 2v6q0 2-2 2h-3q-2 0-2-2ZM3 17h7v4H3ZM14 3h7v4h-7Z')
export const Home = /* @__PURE__ */ glyph('M3 10 10 3q2-2 4 0l7 7v8q0 3-3 3h-4v-7h-4v7H6q-3 0-3-3Z')
export const LogOut = /* @__PURE__ */ glyph('', 'M11 3H7Q3 3 3 7v10q0 4 4 4h4m-1-9h12m-5-5 5 5-5 5')
export const Power = /* @__PURE__ */ glyph('', 'M12 2v10M6 5a9 9 0 1 0 12 0')
export const RefreshCw = /* @__PURE__ */ glyph('', 'M3 9a9.5 9.5 0 0 1 16-4l2 3m0-5v6h-6m6 6a9.5 9.5 0 0 1-16 4l-2-3m0 5v-6h6')
export const RotateCcw = /* @__PURE__ */ glyph('', 'M3 3v6h6M3 9a9.5 9.5 0 1 1 1 8')
export const Repeat = /* @__PURE__ */ glyph('', 'M3 11V9q0-4 4-4h13l-3-3m0 6 3-3m1 8v2q0 4-4 4H4l3 3m0-6-3 3')
export const Loader2 = /* @__PURE__ */ glyph('', 'M12 2a10 10 0 1 1-9.5 7')

// Status, time and security
export const Circle = /* @__PURE__ */ glyph('', ring)
export const Check = /* @__PURE__ */ glyph('', 'M3.5 12.5 9 18 20.5 6.5')
export const CheckCheck = /* @__PURE__ */ glyph('', 'M2 12l5 5 10-11M11 15l3 3 8-9')
export const CheckCircle2 = /* @__PURE__ */ glyph(ring, 'M7.5 12l3 3 6-6')
export const CheckSquare = /* @__PURE__ */ glyph(box, 'M7.5 12l3 3 6-6')
export const XCircle = /* @__PURE__ */ glyph(ring, 'M9 9l6 6m0-6-6 6')
export const Info = /* @__PURE__ */ glyph(ring, 'M11 11h1v5h1M12 7.5h.01')
export const HelpCircle = /* @__PURE__ */ glyph(ring, 'M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 13.5M12 17h.01')
export const AlertCircle = /* @__PURE__ */ glyph(ring, alertMark)
export const AlertTriangle = /* @__PURE__ */ glyph('M10 4q2-3.5 4 0l8 14q1 3-2 3H4q-3 0-2-3Z', 'M12 9v4m0 4h.01')
export const Clock = /* @__PURE__ */ glyph(ring, 'M12 6v6l4 2')
export const History = /* @__PURE__ */ glyph('', 'M2.5 4v5H8M3 9a9.5 9.5 0 1 1 .6 8M12 7v5l4 2')
export const Calendar = /* @__PURE__ */ glyph('M3 8Q3 5 6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3Z', 'M7 2v5m10-5v5M3 10h18M8 14h.3M12 14h.3M16 14h.3M8 17.5h.3M12 17.5h.3')
export const Shield = /* @__PURE__ */ glyph(shield)
export const ShieldCheck = /* @__PURE__ */ glyph(shield, 'M8 12l3 3 5-6')
export const ShieldAlert = /* @__PURE__ */ glyph(shield, alertMark)
export const Lock = /* @__PURE__ */ glyph('M4 13q0-3 3-3h10q3 0 3 3v5q0 3-3 3H7q-3 0-3-3Z', 'M7 10V7a5 5 0 0 1 10 0v3m-5 4v3')
export const Unlock = /* @__PURE__ */ glyph('M4 13q0-3 3-3h10q3 0 3 3v5q0 3-3 3H7q-3 0-3-3Z', 'M7 10V7a5 5 0 0 1 10-1m-5 8v3')
export const KeyRound = /* @__PURE__ */ glyph('M9 11a7 7 0 1 1 5 5L9 21H2v-5l3-3h3v-2Z', 'M16.5 7.5h.01')
export const Key = /* @__PURE__ */ glyph('M13 9a6 6 0 1 1-1 6H3V9Z', 'M7 10v4M17 12h.1')
export const Eye = /* @__PURE__ */ glyph('M1.5 12Q5 4.5 12 4.5T22.5 12Q19 19.5 12 19.5T1.5 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0')
export const EyeOff = /* @__PURE__ */ glyph('', 'M3 3l18 18M9 5a11 11 0 0 1 13 7l-2.5 3.5M5.5 6.5 2 12q5 10 15 6M9 10a3.5 3.5 0 0 0 5 5')
export const Sun = /* @__PURE__ */ glyph('M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0', 'M12 1.5V3m0 18v1.5M1.5 12H3m18 0h1.5M4.5 4.5l1 1m13 13 1 1m-15 0 1-1m13-13 1-1')
export const Moon = /* @__PURE__ */ glyph('M20.5 15A9.5 9.5 0 1 1 9 3a9 9 0 0 0 11.5 12Z')
export const Star = /* @__PURE__ */ glyph('M12 2l3.1 6.3 7 1-5 5 1.2 7L12 18l-6.3 3.3 1.2-7-5-5 7-1Z')
export const Bell = /* @__PURE__ */ glyph(bell, 'M10 21q2 2 4 0')
export const BellRing = /* @__PURE__ */ glyph(bell, 'M10 21q2 2 4 0M2 7l2-4m16 0 2 4')

// Documents, files and editing
export const File = /* @__PURE__ */ glyph(page, fold)
export const FileText = /* @__PURE__ */ glyph(page, fold + 'M8 12h8m-8 4h6')
export const FileSpreadsheet = /* @__PURE__ */ glyph(page, fold + 'M8 11h8v6H8ZM8 14h8m-4-3v6')
export const FileCheck2 = /* @__PURE__ */ glyph(page, fold + 'M8 14l2.5 2.5L16 11')
export const FileDown = /* @__PURE__ */ glyph(page, fold + 'M12 10v7m-3-3 3 3 3-3')
export const FileBarChart2 = /* @__PURE__ */ glyph(page, fold + 'M8 17v-3m4 3v-6m4 6v-4')
export const FileCode = /* @__PURE__ */ glyph(page, fold + 'M10 11l-3 3 3 3m4-6 3 3-3 3')
export const FileSignature = /* @__PURE__ */ glyph('M12 21H7q-3 0-3-3V5q0-3 3-3h9q3 0 3 3v3', 'M8 7h5m-5 5h2m3 9 1-4 6-6 3 3-6 6Z')
export const ClipboardList = /* @__PURE__ */ glyph('M8 4H6Q3 4 3 7v12q0 3 3 3h12q3 0 3-3V7q0-3-3-3h-2', 'M8 2h8v5H8Zm0 10h.2M12 12h4m-8 5h.2M12 17h4')
export const BookOpen = /* @__PURE__ */ glyph('M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2Z', 'M12 6v15')
export const Bookmark = /* @__PURE__ */ glyph('M5 6q0-3 3-3h8q3 0 3 3v15l-7-4-7 4Z')
export const Folder = /* @__PURE__ */ glyph(folder)
export const FolderOpen = /* @__PURE__ */ glyph('M2.5 10h20l-3 10H4Z', 'M3 12V6q0-2 2-2h5l3 3h6q2 0 2 3')
export const FolderKanban = /* @__PURE__ */ glyph(folder, 'M8 11v5m4-5v2m4-2v4')
export const Inbox = /* @__PURE__ */ glyph('M2 13l3-9h14l3 9v5q0 2-2 2H4q-2 0-2-2Z', 'M2 13h6q1 6 8 0h6')
export const Archive = /* @__PURE__ */ glyph(archive, 'M10 13h4')
export const ArchiveRestore = /* @__PURE__ */ glyph(archive, 'M12 18v-7m-3 3 3-3 3 3')
export const Paperclip = /* @__PURE__ */ glyph('', 'M8 12l7-7a4 4 0 1 1 5.5 5.5L11 20a6 6 0 0 1-8-9L12 2M7 12l-1 1a2.5 2.5 0 0 0 3.5 3.5L18 8')
export const Download = /* @__PURE__ */ glyph('', 'M12 2v13m-5-5 5 5 5-5M3 15v3q0 3 3 3h12q3 0 3-3v-3')
export const Upload = /* @__PURE__ */ glyph('', 'M12 15V2m-5 5 5-5 5 5M3 15v3q0 3 3 3h12q3 0 3-3v-3')
export const Save = /* @__PURE__ */ glyph('M6 3h10l5 5v10q0 3-3 3H6q-3 0-3-3V6q0-3 3-3Z', 'M8 3v6h7V3M8 21v-7h8v7')
export const Printer = /* @__PURE__ */ glyph('M6 17H4q-2 0-2-2v-5q0-2 2-2h16q2 0 2 2v5q0 2-2 2h-2', 'M6 8V3h12v5M6 14h12v7H6Zm11-3h1')
export const Trash2 = /* @__PURE__ */ glyph('M5 6h14l-1 12q0 3-3 3H9q-3 0-3-3Z', 'M3 6h18M9 6V3h6v3m-5 5v5m4-5v5')
export const Copy = /* @__PURE__ */ glyph(copy, backPage)
export const CopyCheck = /* @__PURE__ */ glyph(copy, backPage + 'M10 14l2.5 2.5L17 12')
export const Pencil = /* @__PURE__ */ glyph('M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20Z', 'M14 6l4 4')
export const Edit = /* @__PURE__ */ glyph('M9 15l1-4 9-9 3 3-9 9Z', 'M10 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-5')
export const Edit3 = /* @__PURE__ */ glyph('M4 17l1-4L16 2l4 4L9 17Z', 'M3 21h18M13 5l4 4')
export const Type = /* @__PURE__ */ glyph('', 'M4 8V4h16v4M12 4v16m-4 0h8')
export const PenTool = /* @__PURE__ */ glyph('M3 3l15 4 2 8-5 5-8-2Z', 'M3 3l7 7m4 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0M13 22l9-9')
export const Image = /* @__PURE__ */ glyph(box, 'M3 17l5-5 4 4 4-5 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0')
export const Camera = /* @__PURE__ */ glyph('M3 9q0-3 3-3h2l2-3h4l2 3h2q3 0 3 3v9q0 2-2 2H5q-2 0-2-2Z', 'M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0')
export const Video = /* @__PURE__ */ glyph('M2 8q0-3 3-3h7q3 0 3 3v8q0 3-3 3H5q-3 0-3-3Z', 'M15 10l7-4v12l-7-4')

// People and communication
export const User = /* @__PURE__ */ glyph(user)
export const UserCheck = /* @__PURE__ */ glyph(person, 'M16 13l2 2 4-5')
export const UserX = /* @__PURE__ */ glyph(person, 'M17 10l5 5m0-5-5 5')
export const UserCog = /* @__PURE__ */ glyph(person, 'M22 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0M19 9v1m0 8v1')
export const Users = /* @__PURE__ */ glyph(person, 'M15 3a4 4 0 0 1 0 8m2 3q5 1 5 6')
export const HandshakeIcon = /* @__PURE__ */ glyph('M2 8l4-4 5 1 3-1 8 5-3 7-6 5-8-5Z', 'M11 5l-4 5 3 1 3-2 6 6m-8 0 4 4')
export const MessageSquare = /* @__PURE__ */ glyph('M6 3h12q4 0 4 4v7q0 4-4 4h-8l-6 4v-5q-2-1-2-3V7q0-4 4-4Z', 'M7 9h10m-10 4h6')
export const MessageCircle = /* @__PURE__ */ glyph('M3 21l1-5a10 9 0 1 1 5 4Z', 'M8 11h.1m4 0h.1m4 0h.1')
export const Send = /* @__PURE__ */ glyph('M2 10 22 2l-7 20-4-9Z', 'M11 13 21 3')
export const Mail = /* @__PURE__ */ glyph('M6 4h12q4 0 4 4v8q0 4-4 4H6q-4 0-4-4V8q0-4 4-4Z', 'M3 6l7 6q2 2 4 0l7-6')
export const Phone = /* @__PURE__ */ glyph('M3 5l4-2 4 5-3 3 5 5 3-3 5 4-2 4Q4 20 3 5Z')
export const LifeBuoy = /* @__PURE__ */ glyph(ring, 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M5 5l4 4m6 6 4 4M5 19l4-4m6-6 4-4')
export const Share2 = /* @__PURE__ */ glyph('M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 'M8 11l7-5M8 13l7 5')
export const Megaphone = /* @__PURE__ */ glyph('M3 9l5-1 12-5v15L8 14H3Z', 'M8 8v6l2 7H6l-2-7')
export const MapPin = /* @__PURE__ */ glyph('M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0Z', 'M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0')
export const Globe = /* @__PURE__ */ glyph(ring, 'M2 12h20M12 2q-8 10 0 20 8-10 0-20Z')
export const Route = /* @__PURE__ */ glyph('M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 'M8 18h10a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h10')
export const Pin = /* @__PURE__ */ glyph('M9 3h10l-3 7 2 5H5l4-5Z', 'M11 15l-4 7')
export const Link = /* @__PURE__ */ glyph('', 'M9 15l6-6m-4-2 3-3a4.5 4.5 0 1 1 6 6l-3 3M7 11l-3 3a4.5 4.5 0 1 0 6 6l3-3')
export const Link2 = /* @__PURE__ */ glyph('', 'M8 7H6a5 5 0 0 0 0 10h2m8-10h2a5 5 0 0 1 0 10h-2M8 12h8')
export const Unlink = /* @__PURE__ */ glyph('', 'M15 4a4 4 0 1 1 5 6l-4 4m-8-4-4 4a4 4 0 1 0 6 6M3 3l18 18')

// Finance, work and analytics
export const DollarSign = /* @__PURE__ */ glyph('', 'M12 2v20M17 6H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H6')
export const IndianRupee = /* @__PURE__ */ glyph('', 'M5 4h14M5 9h14M6 4h4a5 5 0 0 1 0 10H6l8 7')
export const Wallet = /* @__PURE__ */ glyph('M3 8h16q2 0 2 2v9q0 2-2 2H6q-3 0-3-3Z', 'M3 8q0-2 2-2l12-3v5m4 4h-6v5h6')
export const CreditCard = /* @__PURE__ */ glyph('M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3Z', 'M2 10h20M6 15h4')
export const Coins = /* @__PURE__ */ glyph('M14 9A6 6 0 1 1 2 9a6 6 0 0 1 12 0ZM16 10a6 6 0 1 1-7 7', 'M8 7v4m8 3v4')
export const Receipt = /* @__PURE__ */ glyph('M5 2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2Z', 'M9 9h6m-6 5h4')
export const Briefcase = /* @__PURE__ */ glyph('M5 7h14q3 0 3 3v8q0 3-3 3H5q-3 0-3-3v-8q0-3 3-3Z', 'M8 7V4q0-1 1-1h6q1 0 1 1v3M2 11q10 6 20 0m-10 2v3')
export const Building2 = /* @__PURE__ */ glyph('M4 21V5q0-3 3-3h7v19M14 9h6v12', 'M2 21h20M8 7h2m-2 5h2m-2 5h2')
export const Tag = /* @__PURE__ */ glyph('M3 3h9l10 10-9 9L3 12Z', 'M9 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0')
export const Layers = /* @__PURE__ */ glyph('M2 8l10-5 10 5-10 5Z', 'M2 12l10 5 10-5M2 16l10 5 10-5')
export const BarChart3 = /* @__PURE__ */ glyph('M3 12h4v9H3ZM10 4h4v17h-4ZM17 9h4v12h-4Z')
export const BarChart2 = /* @__PURE__ */ glyph('', 'M3 3v18h18M8 16V9m5 7V5m5 11v-4')
export const PieChart = /* @__PURE__ */ glyph('M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8Z')
export const TrendingUp = /* @__PURE__ */ glyph('', 'M2 18l7-7 4 4 9-10m-7 0h7v7')
export const TrendingDown = /* @__PURE__ */ glyph('', 'M2 6l7 7 4-4 9 10m-7 0h7v-7')
export const Activity = /* @__PURE__ */ glyph('', 'M2 12h5l3-9 4 18 3-9h5')
export const Gauge = /* @__PURE__ */ glyph('M3 19a10 10 0 1 1 18 0Z', 'M12 15l5-6M6 12h.1M9 8h.1')
export const Target = /* @__PURE__ */ glyph(ring, 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 12h.01')
export const Award = /* @__PURE__ */ glyph('M19 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0', 'M8 15l-1 7 5-3 5 3-1-7')
export const Gem = /* @__PURE__ */ glyph('M2 9l5-6h10l5 6-10 12Z', 'M2 9h20M12 3 8 9l4 12 4-12Z')

// Tools and technology
export const Zap = /* @__PURE__ */ glyph('M14 2 3 14h8l-1 8 11-13h-8Z')
export const Sparkles = /* @__PURE__ */ glyph('M10 3Q11 11 19 13 11 15 10 23 8 15 1 13 8 11 10 3Z', 'M19 2v6m-3-3h6m-3 13v4m-2-2h4')
export const Brain = /* @__PURE__ */ glyph('M12 6a4 4 0 0 0-8 1q-4 5 0 9a4 4 0 0 0 8 2 4 4 0 0 0 8-2q4-5 0-9a4 4 0 0 0-8-1Z', 'M12 5v14M4 7q4 0 4 3m12 5q-4 0-4-3M5 17l2-2M17 8l3-1')
export const Settings = /* @__PURE__ */ glyph('M10 2h4l1 3 3-1 3 4-2 3v2l2 3-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-3v-2L3 8l3-4 3 1Z', 'M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0')
export const Cloud = /* @__PURE__ */ glyph('M6 20a5 5 0 0 1-1-10 7 7 0 0 1 14-1 5.6 5.6 0 0 1-1 11Z')
export const HardDrive = /* @__PURE__ */ glyph('M2 14 5 4h14l3 10v4q0 2-2 2H4q-2 0-2-2Z', 'M2 13h20M6 16.5h.2m4 0h.2')
export const Server = /* @__PURE__ */ glyph('M3 3h18v7H3ZM3 14h18v7H3Z', 'M7 6.5h.2M7 17.5h.2')
export const Database = /* @__PURE__ */ glyph('M3 6a9 4 0 1 1 18 0v12a9 4 0 0 1-18 0Z', 'M3 6a9 4 0 0 0 18 0M3 12a9 4 0 0 0 18 0')
export const Cpu = /* @__PURE__ */ glyph('M5 5h14v14H5Z', 'M9 9h6v6H9ZM9 2v3m6-3v3m0 14v3m-6-3v3M2 9h3m-3 6h3m14 0h3m-3-6h3')
export const Code = /* @__PURE__ */ glyph('', 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 3l-4 18')
export const Smartphone = /* @__PURE__ */ glyph('M8 2h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3V5q0-3 3-3Z', 'M11 18h2')
export const MonitorSmartphone = /* @__PURE__ */ glyph('M14 9h8v13h-8Z', 'M20 5V3H2v13h9m-3 0v4M5 20h6')
export const Keyboard = /* @__PURE__ */ glyph('M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Z', 'M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8')
export const GitBranch = /* @__PURE__ */ glyph('M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 'M6 15V3m0 12q0-3 6-3t6-3')
export const GitPullRequest = /* @__PURE__ */ glyph('M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 'M6 9v6m12 0V6h-5l3-3m-3 3 3 3')
export const Palette = /* @__PURE__ */ glyph('M12 2a10 10 0 1 0 0 20q3 0 2-3t3-3q5 0 5-5Q21 2 12 2Z', 'M7 10h.1M11 7h.1M16 9h.1M8 15h.1')

export {
  ChevronDown as ChevronDownIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  CheckCircle2 as CheckCircle,
  Pencil as Edit2,
  FileCode as FileCode2,
  Unlink as Link2Off,
  MoreHorizontal as Ellipsis,
}
