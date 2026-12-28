import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, type ReactNode } from 'react'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { OUTCOME, time } from '../lib/format'

export const pin = (color: string, text: string, size = 28) => L.divIcon({ className: '', iconSize: [size, size], html: `<div class="pin" style="background:${color};width:${size}px;height:${size}px">${text.replace(/[^\p{L}\p{N}]/gu, '')}</div>` })
export const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

/** Moves the view when the set of things shown changes, not on every update. */
function Fit({ points, on }: { points: [number, number][]; on: string }) {
  const map = useMap()
  useEffect(() => { if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [50, 50], maxZoom: 15 }) }, [on, points.length > 0]) // eslint-disable-line
  useEffect(() => { const o = new ResizeObserver(() => map.invalidateSize()); o.observe(map.getContainer()); return () => o.disconnect() }, [map])
  return null
}
export function Map({ points, fitKey, dark, still, className, children }: { still?: boolean; points: [number, number][]; fitKey: string; dark?: boolean; className?: string; children: ReactNode }) {
  return <div className={`${dark ? 'dark-map' : ''} ${className ?? ''}`}><MapContainer center={[20.6, 78.9]} zoom={5} scrollWheelZoom={!still} className="h-full w-full" style={{ background: dark ? '#0b1826' : '#eaeef3' }}>
    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' maxZoom={19} />{children}{/* last, so that the children are listening when the view first moves */}<Fit points={points} on={fitKey} /></MapContainer></div>
}
export function Route({ route, color = '#19b5c4' }: { route: any; color?: string }) {
  return <><Polyline positions={route.points.map((p: any) => [p[0], p[1]])} pathOptions={{ color, weight: 4, opacity: 0.85 }} />
    {route.visits.map((v: any, i: number) => v.latitude != null && <Marker key={v.id} position={[v.latitude, v.longitude]} icon={pin('#142b45', String(i + 1), 24)}><Tooltip>{v.doctor}, {time(v.checked_in_at)}<br />{v.outcome ? OUTCOME[v.outcome] : 'In progress'}</Tooltip></Marker>)}</>
}
