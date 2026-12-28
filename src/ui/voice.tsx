import { Mic } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { cx, useToast } from '.'

// Voice typing uses the browser's own speech service, so it is free and no audio reaches our server.
const Speech = () => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
const PROBLEM: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings.',
  'service-not-allowed': 'Voice typing is not available here. Use the microphone on your keyboard instead.',
  'audio-capture': 'No microphone was found.', network: 'Voice typing needs an internet connection.', 'no-speech': 'Nothing was heard. Please try again.',
}
type Box = HTMLInputElement | HTMLTextAreaElement
/** Types into the box as a person would, so every form handles it in the usual way. */
function write(el: Box, text: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, el.maxLength > 0 ? text.slice(0, el.maxLength) : text)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const join = (before: string, said: string) => {
  const t = said.trim().replace(/\s+/g, ' '), b = before.trimEnd()
  if (!t) return before
  return !b || /[.!?\n]$/.test(b) ? `${b && `${b} `}${t[0].toUpperCase()}${t.slice(1)}` : `${b} ${t}`
}
let stopOther: (() => void) | null = null // one microphone at a time

export function MicButton({ box, label }: { box: RefObject<Box | null>; label: string }) {
  const [on, setOn] = useState(false), stop = useRef<(() => void) | null>(null), toast = useToast()
  useEffect(() => () => stop.current?.(), [])
  if (!Speech()) return null

  const start = () => {
    const el = box.current
    if (!el) return
    stopOther?.()
    let active = true, heard = false, base = el.value, rec: any = null
    const finish = () => {
      if (!active) return
      active = false; el.removeEventListener('input', typed); if (stopOther === finish) stopOther = null
      stop.current = null; setOn(false); try { rec?.stop() } catch { /* already stopped */ }
    }
    const typed = (e: Event) => { if (e.isTrusted) finish() } // typing by hand takes over
    // One phrase at a time, then listen again: phones repeat words in continuous mode.
    const listen = () => {
      let said = '', failed = ''
      rec = new (Speech())(); rec.lang = 'en-IN'; rec.interimResults = true; rec.continuous = false
      rec.onresult = (e: any) => {
        if (!active) return
        said = Array.from(e.results as ArrayLike<any>, (r) => r[0].transcript).join(' ')
        if (said.trim()) { heard = true; write(el, join(base, said)) }
      }
      rec.onerror = (e: any) => { failed = e.error }
      rec.onend = () => {
        if (!active) return
        if (failed && failed !== 'aborted' && !(failed === 'no-speech' && heard)) toast(PROBLEM[failed] ?? 'Voice typing stopped. Please try again.', 'error')
        if (failed || !said.trim()) return finish()
        base = el.value
        try { listen() } catch { finish() }
      }
      rec.start()
    }
    el.addEventListener('input', typed); stop.current = stopOther = finish; setOn(true)
    try { listen() } catch { finish(); toast('Voice typing could not start. Please try again.', 'error') }
  }
  return <>
    <button type="button" aria-label={`${on ? 'Stop voice typing' : 'Speak'}: ${label}`} aria-pressed={on} onClick={() => (on ? stop.current?.() : start())}
      className={cx('absolute top-0 right-0 grid h-11 w-11 place-items-center rounded-lg', on ? 'animate-pulse bg-[#b93232] text-white' : 'text-teal-dark hover:bg-teal-soft')}><Mic size={19} /></button>
    {on && <div role="status" className="mt-1 text-xs font-medium text-[#a02c2c]">Listening. Tap the microphone to stop. Your browser's speech service turns your voice into text.</div>}
  </>
}
