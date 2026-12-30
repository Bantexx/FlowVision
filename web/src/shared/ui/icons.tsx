import type { SVGProps } from 'react'

export type IconName = 'menu' | 'star' | 'application' | 'server' | 'person'
  | 'map' | 'layers' | 'search' | 'plus' | 'chevron-down' | 'chevron-right'
  | 'close' | 'arrow-up-right' | 'link' | 'flow' | 'history' | 'sparkles'
  | 'panel-left' | 'info' | 'cube' | 'publish' | 'eye' | 'trash' | 'fit'
  | 'folder' | 'grid' | 'branch' | 'check' | 'zoom-in' | 'zoom-out' | 'grip'
  | 'database' | 'monitor' | 'globe' | 'code' | 'sun' | 'moon' | 'pencil'

const paths: Record<IconName, React.ReactNode> = {
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  application: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M6 6.5h.1m3 0h.1M9.5 12.5 7 15l2.5 2.5m5-5 2.5 2.5-2.5 2.5" /></>,
  server: <><rect x="3" y="4" width="18" height="6" rx="1.5" /><rect x="3" y="14" width="18" height="6" rx="1.5" /><path d="M7 7h.1m-.1 10h.1M11 7h6m-6 10h6" /></>,
  person: <><circle cx="12" cy="7" r="3" /><path d="M5 20v-2a7 7 0 0 1 14 0v2z" /></>,
  star: <path d="m12 2 3 6.6 7 1-5.1 5 .9 7L12 18.3l-6.1 3.3 1-7L2 9.6l7-1z" />,
  map: <>
    <path d="M4.5 6.5 9 4.8l6 2.4 4.5-1.7v11.6L15 19l-6-2.4-4.5 1.7z" />
    <path d="M9 4.8v11.8M15 7.2v11.8" />
  </>,
  layers: <>
    <path d="m12 3.6 8.4 4.2-8.4 4.2-8.4-4.2z" />
    <path d="m4.2 12.4 7.8 3.9 7.8-3.9M4.2 16.6l7.8 3.9 7.8-3.9" />
  </>,
  search: <><circle cx="11" cy="11" r="6.2" /><path d="m15.6 15.6 4.2 4.2" /></>,
  'zoom-in': <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5M7.5 10.5h6m-3-3v6" /></>,
  'zoom-out': <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5M7.5 10.5h6" /></>,
  grip: <path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" strokeWidth={3} />,
  plus: <path d="M12 5v14M5 12h14" />,
  'chevron-down': <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  'chevron-right': <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  'arrow-up-right': <path d="M7 17 17 7M9 7h8v8" />,
  link: <><path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l2.4-2.4a3.5 3.5 0 1 0-5-5l-1.3 1.3" /><path d="M13.5 10.5a3.5 3.5 0 0 0-5 0l-2.4 2.4a3.5 3.5 0 1 0 5 5l1.3-1.3" /></>,
  flow: <><circle cx="5.5" cy="6.5" r="2" /><circle cx="18.5" cy="17.5" r="2" /><path d="M7.4 7.6c4.2 1.3 3.4 8.4 9.2 9.2" /><path d="m14.4 16.9 2.6-.5.5-2.6" /></>,
  history: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 8.9" /><path d="M4.5 4.5v4.4h4.4M12 8v4.4l3 1.8" /></>,
  sparkles: <><path d="m12 4 1.6 4.2L18 9.8l-4.4 1.6L12 15.6l-1.6-4.2L6 9.8l4.4-1.6z" /><path d="m18.5 15 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>,
  'panel-left': <><rect x="3.5" y="4.5" width="17" height="15" rx="2.2" /><path d="M9.5 4.5v15" /></>,
  info: <><circle cx="12" cy="12" r="7.5" /><path d="M12 11v5M12 8.2v.2" /></>,
  cube: <><path d="m12 3.8 7.2 4v8.4L12 20.2l-7.2-4V7.8z" /><path d="m4.8 7.8 7.2 4 7.2-4M12 11.8v8.4" /></>,
  publish: <><path d="M12 15.5V4.8M8.4 8.4 12 4.8l3.6 3.6" /><path d="M5 14.5v3.3a1.7 1.7 0 0 0 1.7 1.7h10.6a1.7 1.7 0 0 0 1.7-1.7v-3.3" /></>,
  eye: <><path d="M3.5 12S6.8 6.4 12 6.4 20.5 12 20.5 12 17.2 17.6 12 17.6 3.5 12 3.5 12Z" /><circle cx="12" cy="12" r="2.6" /></>,
  trash: <><path d="M4.8 6.8h14.4M9.5 6.8V4.9h5v1.9M6.8 6.8l.8 12.1h8.8l.8-12.1" /><path d="M10.2 10.5v5M13.8 10.5v5" /></>,
  fit: <><path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15" /></>,
  folder: <path d="M3.8 7.2a1.8 1.8 0 0 1 1.8-1.8h3.3l1.8 2.1h7.5a1.8 1.8 0 0 1 1.8 1.8v7.8a1.8 1.8 0 0 1-1.8 1.8H5.6a1.8 1.8 0 0 1-1.8-1.8z" />,
  grid: <><rect x="4" y="4" width="6.4" height="6.4" rx="1.4" /><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.4" /><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.4" /><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.4" /></>,
  branch: <><circle cx="7" cy="5.5" r="2" /><circle cx="7" cy="18.5" r="2" /><circle cx="17" cy="9" r="2" /><path d="M7 7.5v9M9 18.5h3.5a2 2 0 0 0 2-2v-4" /></>,
  check: <path d="m5 12.5 4.4 4.4L19 7" />,
  database: <><ellipse cx="12" cy="6" rx="7.2" ry="2.8" /><path d="M4.8 6v6c0 1.5 3.2 2.8 7.2 2.8s7.2-1.3 7.2-2.8V6" /><path d="M4.8 12v6c0 1.5 3.2 2.8 7.2 2.8s7.2-1.3 7.2-2.8v-6" /></>,
  monitor: <><rect x="3.5" y="4.5" width="17" height="12" rx="1.8" /><path d="M9 20h6M12 16.5V20" /></>,
  globe: <><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c2.4 2.2 3.6 5 3.6 8s-1.2 5.8-3.6 8c-2.4-2.2-3.6-5-3.6-8s1.2-5.8 3.6-8Z" /></>,
  code: <path d="M9 4.5 4 12l5 7.5M15 4.5 20 12l-5 7.5" />,
  sun: <><circle cx="12" cy="12" r="3.6" /><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8.2 8.2 0 1 0 20 14.5Z" />,
  pencil: <><path d="M4.5 19.5h4L19 9a2.1 2.1 0 0 0-3-3L5.5 16.5z" /><path d="m14.5 7.5 3 3" /></>,
}

export function Icon({ name, size = 16, strokeWidth = 1.7, ...rest }: { name: IconName; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
    {paths[name]}
  </svg>
}
