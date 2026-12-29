import { CalendarDays, ChartColumn, ClipboardList, LayoutDashboard, LogOut, MapPinned, Menu, PanelLeftClose, PanelLeftOpen, Settings as Cog, Stethoscope, Users, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useAuth } from '../lib/auth'
import { Loading, cx } from '../ui'
import { Avatar } from '../ui/Avatar'
import { Mark } from '../ui/Brand'
import Dashboard from './Dashboard'

const Live = lazy(() => import('./Live')), Planner = lazy(() => import('./Planner')), Executives = lazy(() => import('./Executives')), ExecutiveProfile = lazy(() => import('./ExecutiveProfile'))
const Doctors = lazy(() => import('./Doctors')), Referrals = lazy(() => import('./Referrals')), Reports = lazy(() => import('./Reports')), Settings = lazy(() => import('./Settings'))
const NAV: [string, string, LucideIcon][] = [['/admin', 'Dashboard', LayoutDashboard], ['/admin/live', 'Live Tracking', MapPinned], ['/admin/planner', 'Visit Planner', CalendarDays], ['/admin/executives', 'Executives', Users], ['/admin/doctors', 'Doctors', Stethoscope], ['/admin/referrals', 'Patient Referrals', ClipboardList], ['/admin/reports', 'Reports', ChartColumn]]

export default function AdminApp() {
  const { user, signOut } = useAuth(), [slim, setSlim] = useState(() => localStorage.getItem('fc-slim') === '1'), [open, setOpen] = useState(false), here = useLocation().pathname
  const item = ([to, label, Icon]: [string, string, LucideIcon]) => {
    const on = to === '/admin' ? here === to : here.startsWith(to)
    return <NavLink key={to} to={to} title={slim ? label : undefined} onClick={() => setOpen(false)} className={cx('flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium', on ? 'bg-teal text-white' : 'text-white/75 hover:bg-white/10 hover:text-white')}><Icon size={19} className="shrink-0" /><span className={cx(slim && 'md:sr-only')}>{label}</span></NavLink>
  }
  const side = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-white/75 hover:bg-white/10 hover:text-white'
  return <div className="flex min-h-dvh">
    {open && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-navy/50 md:hidden" onClick={() => setOpen(false)} />}
    <aside className={cx('fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-navy p-3 transition-transform md:sticky md:top-0 md:h-dvh md:translate-x-0', slim && 'md:w-[4.25rem]', open ? 'translate-x-0' : '-translate-x-full')}>
      <div className="mb-5 flex h-11 items-center gap-2.5 px-1.5 font-semibold whitespace-nowrap text-white"><Mark size={32} tile /><span className={cx(slim && 'md:sr-only')}>Field Connect</span></div>
      <nav className="flex flex-1 flex-col gap-1">{NAV.map(item)}</nav>
      <div className="grid grid-cols-1 gap-1 border-t border-white/10 pt-3">{item(['/admin/settings', 'Settings', Cog])}
        <div className={cx('my-1 flex min-w-0 items-center gap-2.5 border-y border-white/10 py-2.5', slim ? 'px-1.5 md:flex-col' : 'px-1.5')}><Avatar name={user?.full_name || user?.username || 'Admin'} /><span className={cx('min-w-0 flex-1 text-sm leading-tight text-white', slim && 'md:sr-only')}><strong className="block truncate font-medium">{user?.full_name || user?.username}</strong><span className="text-xs text-white/65">Admin</span></span>
          <button className="grid size-9 shrink-0 place-items-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={18} /></button></div>
        <button className={cx(side, 'hidden md:flex')} aria-label={slim ? 'Expand menu' : 'Collapse menu'} onClick={() => { setSlim(!slim); localStorage.setItem('fc-slim', slim ? '0' : '1') }}>{slim ? <PanelLeftOpen size={19} /> : <><PanelLeftClose size={19} />Collapse</>}</button></div>
    </aside>
    <div className="min-w-0 flex-1"><div className="flex items-center gap-2 bg-navy px-3 py-2 font-semibold text-white md:hidden"><button aria-label="Open menu" className="p-2" onClick={() => setOpen(true)}><Menu /></button>Field Connect</div>
      <Suspense fallback={<Loading />}><Routes><Route index element={<Dashboard />} /><Route path="live" element={<Live />} /><Route path="planner" element={<Planner />} /><Route path="executives" element={<Executives />} /><Route path="executives/:id" element={<ExecutiveProfile />} /><Route path="doctors" element={<Doctors />} /><Route path="referrals" element={<Referrals />} /><Route path="reports" element={<Reports />} /><Route path="settings" element={<Settings />} /><Route path="*" element={<Navigate to="/admin" replace />} /></Routes></Suspense></div>
  </div>
}
