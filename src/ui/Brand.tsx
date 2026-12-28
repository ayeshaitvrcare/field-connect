import { cx } from '.'

/** The Thyrocare mark. On dark backgrounds it sits on a white tile. */
export const Mark = ({ size = 30, tile }: { size?: number; tile?: boolean }) => (
  <svg viewBox="0 0 300 300" width={size} height={size} aria-hidden className={cx('shrink-0', tile && 'rounded-md bg-white p-1')}>
    <path d="M100 0v100H0A100 100 0 0 1 100 0zM100 100h100v100H100zM200 200h100a100 100 0 0 1-100 100z" fill="#23446F" />
    <path d="M100 0h100v100H100zM0 100h100v100H0zM200 100h100v100H200zM100 200h100v100H100z" fill="#3E8E85" />
  </svg>
)
export const Logo = ({ size = 38 }: { size?: number }) => (
  <span className="inline-flex items-center gap-3"><Mark size={size} />
    <span className="leading-none"><span className="block text-xl font-bold tracking-tight text-navy">Thyrocare</span><span className="mt-1.5 block text-[10.5px] font-medium tracking-[0.18em] text-muted uppercase">Field Connect</span></span></span>
)
