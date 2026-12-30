export function BrandMark({ size = 30, className = '' }: { size?: number; className?: string }) {
  return <svg className={'brand-mark ' + className} width={size} height={size} viewBox="0 0 32 32"
    fill="none" aria-hidden="true" focusable="false">
    <path d="M2 10.2 16 2.1 30 10.2l-6.3 3.7L16 9.5l-7.7 4.4zm0 4L16 22.3l14-8.1v6.4L16 28.7 2 20.6z" fill="#81a7ff" />
    <path d="m10 15 6-3.5 6 3.5-6 3.5z" fill="#bedaff" />
    <path d="M16 22.3v6.4l14-8.1v-6.4z" fill="#477bff" />
  </svg>
}

export function BrandWord({ className = '' }: { className?: string }) {
  return <span className={'brand-word ' + className}>Flow<span className="brand-word-accent">Vision</span></span>
}
