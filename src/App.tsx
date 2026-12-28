import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { useAuth } from './lib/auth'
import { configured } from './lib/supabase'
import Login from './Login'
import { Button, Empty, Loading, Notice } from './ui'

const AdminApp = lazy(() => import('./admin/AdminApp')), ExecutiveApp = lazy(() => import('./executive/ExecutiveApp'))
const DoctorApp = lazy(() => import('./doctor/DoctorApp')), PublicReferral = lazy(() => import('./referral/PublicReferral'))

function Private() {
  const { user, loading, offline } = useAuth()
  if (loading) return <Loading />
  // A saved session with no connection is not a sign-out.
  if (!user && offline) return <Empty title="No connection">You are still signed in. Check your internet and try again.<div className="mt-3"><Button onClick={() => location.reload()}>Try again</Button></div></Empty>
  if (!user) return <Login />
  const home = '/' + user.role, Module = { admin: AdminApp, executive: ExecutiveApp, doctor: DoctorApp }[user.role]
  return <Routes><Route path={home + '/*'} element={<Module />} /><Route path="*" element={<Navigate to={home} replace />} /></Routes>
}
export default function App() {
  if (!configured) return <div className="mx-auto max-w-lg p-8"><Notice>The database is not connected yet. Copy .env.example to .env.local, fill in the Supabase values, then restart. See SETUP.md.</Notice></div>
  return <Suspense fallback={<Loading />}><Routes><Route path="/r/:token" element={<PublicReferral />} /><Route path="*" element={<Private />} /></Routes></Suspense>
}
