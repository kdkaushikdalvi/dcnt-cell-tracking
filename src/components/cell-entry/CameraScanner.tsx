import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { createBarcodeDetector } from '../../lib/barcode'

/** Reads the first QR code or barcode in an image file; null if none was found. Throws if the image can't be read. */
export async function readCodeFromImage(file: File): Promise<string | null> {
  let bitmap: ImageBitmap | undefined
  try {
    const detector = createBarcodeDetector()
    bitmap = await createImageBitmap(file)
    const results = await detector.detect(bitmap)
    return results[0]?.rawValue || null
  } finally {
    bitmap?.close()
  }
}

interface CameraScannerProps {
  onDetected: (value: string) => void
  onClose: () => void
  eyebrow?: string
  help?: string
  continuous?: boolean
  /** Shown inside the dialog, e.g. the last code that was sent. */
  status?: string
}

export default function CameraScanner({ onDetected, onClose, eyebrow = 'SORTED CELLS', help = 'Point the camera at a code. Cell will fill automatically.', continuous = false, status }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  // Keep the latest callback in a ref so parent re-renders don't restart the camera.
  const onDetectedRef = useRef(onDetected)
  onDetectedRef.current = onDetected

  useEffect(() => {
    let active = true
    let stream: MediaStream | undefined
    let timer: number | undefined
    let scanning = false
    let lastValue = ''
    // When lastValue was last in view: the same code is only reported again after it has left the camera.
    let lastSeenAt = 0

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(window.isSecureContext
          ? 'Camera access is unavailable in this browser. Try Safari or attach a barcode image.'
          : 'Camera needs a secure HTTPS connection on iPhone. Open the HTTPS scanner link, then allow camera access.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        const detector = createBarcodeDetector()
        timer = window.setInterval(async () => {
          if (!active || scanning || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
          scanning = true
          try {
            const results = await detector.detect(video)
            const value = results[0]?.rawValue
            const now = Date.now()
            if (active && value) {
              const repeat = continuous && value === lastValue && now - lastSeenAt < 1500
              lastValue = value
              lastSeenAt = now
              if (!repeat) {
                navigator.vibrate?.(80)
                onDetectedRef.current(value)
              }
            }
          } catch {
            // A single unreadable frame is normal; keep scanning.
          } finally {
            scanning = false
          }
        }, 250)
      } catch {
        setError('Camera access was denied or unavailable. Attach a barcode image instead.')
      }
    }

    void start()
    return () => {
      active = false
      if (timer !== undefined) window.clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return <div className="scanner-overlay"><section className="scanner-dialog" role="dialog" aria-modal="true" aria-labelledby="scanner-title"><div className="scanner-header"><div><p className="page-eyebrow">{eyebrow}</p><h2 id="scanner-title">Scan QR Code or Barcode</h2></div><button type="button" className="icon-button" aria-label="Close scanner" onClick={onClose}><X size={19} /></button></div><div className="scanner-view">{!error && <video ref={videoRef} muted playsInline />}{error && <p>{error}</p>}<span className="scanner-guide" /></div>{status && <p className="scanner-status" role="status">{status}</p>}<p className="scanner-help">{help}</p><button type="button" className="scanner-cancel" onClick={onClose}>Cancel</button></section></div>
}
