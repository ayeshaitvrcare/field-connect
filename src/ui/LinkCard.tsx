import { Download, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { referralUrl } from '../lib/format'
import { Button, CopyButton } from '.'

/** Referral link with QR code: copy, share, download. */
export function LinkCard({ token, doctor }: { token: string; doctor: string }) {
  const url = referralUrl(token), [img, setImg] = useState('')
  useEffect(() => { void QRCode.toDataURL(url, { width: 720, margin: 2, color: { dark: '#142b45' } }).then(setImg) }, [url])
  const download = () => { const a = document.createElement('a'); a.href = img; a.download = `referral-qr-${doctor.replace(/\W+/g, '-').toLowerCase()}.png`; a.click() }
  return (
    <div className="grid justify-items-center gap-4 text-center">{img && <img src={img} alt={`Referral QR code for ${doctor}`} className="w-52 rounded-xl border border-line" />}
      <p className="max-w-full text-xs break-all text-muted">{url}</p>
      <div className="flex flex-wrap justify-center gap-2"><CopyButton text={url} />
        {'share' in navigator && <Button icon={Share2} onClick={() => navigator.share({ title: 'Patient referral link', text: `Referral link for ${doctor}`, url }).catch(() => {})}>Share</Button>}
        <Button icon={Download} onClick={download} disabled={!img}>Download QR</Button></div></div>
  )
}
