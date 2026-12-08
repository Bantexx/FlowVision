import { useId } from 'react'

/** The FlowVision aperture: two chevrons flowing through a rounded gate. */
export function BrandMark({ size = 30, className = '' }: { size?: number; className?: string }) {
  const gradient = useId().replace(/:/g, '')
  return <svg className={'brand-mark ' + className} width={size} height={size} viewBox="0 0 32 32"
    fill="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={gradient} x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
        <stop stopColor="#2F6BFF" />
        <stop offset=".55" stopColor="#6F8CFF" />
        <stop offset="1" stopColor="#9B8CFF" />
      </linearGradient>
    </defs>
    <rect x="1.4" y="1.4" width="29.2" height="29.2" rx="9.2" fill="#0A1120" stroke={'url(#' + gradient + ')'} strokeWidth="1.3" />
    <path d="M8.6 11.4 14 16l-5.4 4.6" stroke={'url(#' + gradient + ')'} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14.6 11.4 20 16l-5.4 4.6" stroke="#7BA6FF" strokeOpacity=".5" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="23.6" cy="16" r="2.1" fill={'url(#' + gradient + ')'} />
  </svg>
}

export function BrandWord({ className = '' }: { className?: string }) {
  return <span className={'brand-word ' + className}>Flow<span className="brand-word-accent">Vision</span></span>
}
