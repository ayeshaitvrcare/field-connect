import { type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { Mark } from './Brand'
import { cx } from '.'

export function MobileShell({ nav, status, wide, children }: { /** Uses the whole width of a computer screen. */ wide?: boolean; nav: [string, string, LucideIcon][]; status?: ReactNode; children: ReactNode }) {
  return (
    <div className={cx('mx-auto min-h-dvh max-w-2xl pb-24', wide && 'lg:max-w-[1440px]')}>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-navy px-4 py-3 text-white"><span className="flex items-center gap-2.5 font-semibold"><Mark size={28} tile />Field Connect</span>{status}</header>
      <main className="space-y-4 p-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"><div className="mx-auto flex max-w-2xl">
        {nav.map(([to, label, Icon]) => <NavLink key={to} to={to} end className={({ isActive }) => cx('flex min-h-15 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-teal-dark' : 'text-muted')}><Icon size={21} />{label}</NavLink>)}
      </div></nav>
    </div>
  )
}
