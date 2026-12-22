import { useState } from 'react'
import { Camera, Check, Wifi } from 'lucide-react'
import CameraScanner from '../components/cell-entry/CameraScanner'

export default function WirelessScannerPage() {
  const [scanning, setScanning] = useState(false)
  const [status, setStatus] = useState('Ready to connect to the desktop app.')
  const [last, setLast] = useState('')

  async function send(value: string) {
    try {
      const response = await fetch('/api/scans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, createdAt: Date.now() }),
      })
      if (!response.ok) throw new Error('Send failed')
      setLast(value)
      setStatus('Sent to the desktop app')
      // Keep the camera active so consecutive cells can be scanned hands-free.
    } catch {
      setStatus('Could not reach the app. Check that both devices are on the same Wi-Fi and the app server is running.')
      setScanning(false)
    }
  }

  return <main style={{ maxWidth: 480, margin: '0 auto', padding: '32px 20px', fontFamily: 'system-ui, sans-serif' }}>
    <p style={{ color: '#52647a', fontSize: 13, fontWeight: 700, letterSpacing: 1 }}>WIRELESS SCANNER</p>
    <h1>Scan a barcode</h1>
    <p>Point your iPhone camera at a barcode or QR code. The value is sent to the desktop app on your Wi-Fi.</p>
    <button onClick={() => { setStatus(''); setScanning(true) }} style={{ width: '100%', padding: 18, fontSize: 18, border: 0, borderRadius: 12, background: '#1769d2', color: 'white' }}><Camera size={19} />&nbsp; Start scanning</button>
    <p role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Wifi size={18} />{status}</p>
    {last && <p><Check size={16} /> Last scan: <strong>{last}</strong></p>}
    {scanning && <CameraScanner continuous eyebrow="WIRELESS SCANNER" help="Scan cells one after another. Close the camera when finished." status={last ? `Sent: ${last}` : 'Point the camera at a code.'} onDetected={send} onClose={() => setScanning(false)} />}
  </main>
}
