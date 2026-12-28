import L from 'leaflet'
import { useState } from 'react'
import { Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { useNavigate } from 'react-router'
import { STATUS, STATUS_COLOR } from '../lib/format'
import { Map } from '../ui/Map'

export const state = (e: any) => (e.location_unavailable ? 'unavailable' : e.status)
const safe = (s: string) => s.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '').replace(/'/g, '&#39;')
const label = (e: any) => L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="name-pin" style="--c:${STATUS_COLOR[state(e)]}">${safe(e.name.split(/\s+/)[0])}</div>` })
const circle = (n: number) => L.divIcon({ className: '', iconSize: [36, 36], html: `<div class="group-pin">${n}</div>` })

/** People whose labels would overlap at this zoom are shown as one numbered circle. */
function People({ rows }: { rows: any[] }) {
  const map = useMap(), go = useNavigate(), [, redraw] = useState(0); useMapEvents({ zoomend: () => redraw((n) => n + 1) })
  const groups: { at: L.Point; all: any[] }[] = []
  for (const e of rows) {
    const at = map.project([e.latitude, e.longitude]), g = groups.find((x) => Math.abs(x.at.x - at.x) < 64 && Math.abs(x.at.y - at.y) < 32)
    if (g) g.all.push(e); else groups.push({ at, all: [e] })
  }
  return groups.map(({ all }) => {
    const e = all[0]
    if (all.length === 1) return <Marker key={e.executive_id} position={[e.latitude, e.longitude]} icon={label(e)} title={e.name} eventHandlers={{ click: () => go(`/admin/live?executive=${e.executive_id}`) }}><Tooltip offset={[0, -34]} direction="top">{e.name}: {STATUS[state(e)]}</Tooltip></Marker>
    const box = L.latLngBounds(all.map((x) => [x.latitude, x.longitude]))
    return <Marker key={all.map((x) => x.executive_id).join()} position={box.getCenter()} icon={circle(all.length)} title={`${all.length} executives`} eventHandlers={{ click: () => map.fitBounds(box, { padding: [70, 70], maxZoom: 17 }) }}><Tooltip direction="top" offset={[0, -16]}>{all.map((x) => <div key={x.executive_id}>{x.name}: {STATUS[state(x)]}</div>)}</Tooltip></Marker>
  })
}
export default function FieldMap({ rows, fitKey }: { rows: any[]; fitKey: string }) {
  return <Map still className="absolute inset-0" points={rows.map((e) => [e.latitude, e.longitude])} fitKey={fitKey}><People rows={rows} /></Map>
}
