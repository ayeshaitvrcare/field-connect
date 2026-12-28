const COLORS = ['#2b6f77', '#43338a', '#7a5f1d', '#8a4a2b', '#2f4f8a', '#6a2f7d', '#7d2f47', '#2c6b45']
export function Avatar({ name }: { name: string }) {
  const n = [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 0), text = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white" style={{ background: COLORS[n % COLORS.length] }}>{text}</span>
}
