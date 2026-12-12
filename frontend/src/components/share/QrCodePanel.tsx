import { useRef } from 'react'
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react'
import { Download, FileCode2, Printer, QrCode } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { publicFormUrl } from '@/services/api'
import { cn } from '@/lib/utils'
import type { FormStatus } from '@/types/api'

const PNG_SIZE = 1024
const PRINT_SIZE = 320
const QR_LEVEL = 'M'
const QR_MARGIN = 4

interface QrCodePanelProps {
  /** Public slug. The QR code encodes only the public URL built from it, never a manage token. */
  slug: string
  title: string
  status: FormStatus
  className?: string
}

/** "my-form-title" style base name for downloads. */
function fileBaseName(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${base || 'feedback-form'}-qr`
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '')
}

const PRINT_CSS = `
  @page { margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #18181b; }
  .card { margin: 0 auto; max-width: 420px; padding: 32px; border: 2px solid #e4e4e7; border-radius: 20px; text-align: center; }
  h1 { margin: 0 0 20px; font-size: 24px; line-height: 1.25; word-wrap: break-word; }
  svg { display: block; margin: 0 auto; width: ${PRINT_SIZE}px; height: ${PRINT_SIZE}px; }
  .cta { margin: 20px 0 6px; font-size: 20px; font-weight: 600; }
  .url { margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #52525b; word-break: break-all; }
`

/**
 * QR code for a published form's public link: preview, PNG (1024 px) / SVG download and a
 * print-friendly card. Draft and closed forms show a hint instead.
 */
export function QrCodePanel({ slug, title, status, className }: QrCodePanelProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const url = publicFormUrl(slug)

  if (status !== 'published') {
    return (
      <div
        className={cn(
          'flex flex-col items-center gap-3 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground',
          className,
        )}
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-muted">
          <QrCode className="size-5" aria-hidden="true" />
        </span>
        <p className="font-medium text-foreground">Publish to get a QR code</p>
        <p>
          {status === 'closed'
            ? 'This form is closed. Reopen it to share the QR code again.'
            : 'Once the form is published, print its QR code on tables, receipts or posters.'}
        </p>
      </div>
    )
  }

  const downloadPng = () => {
    const source = canvasRef.current
    if (!source) {
      toast.error('The QR code is not ready yet. Please try again.')
      return
    }
    // Normalise to exactly 1024x1024 regardless of devicePixelRatio
    const output = document.createElement('canvas')
    output.width = PNG_SIZE
    output.height = PNG_SIZE
    const context = output.getContext('2d')
    if (!context) {
      toast.error('Your browser cannot create PNG files.')
      return
    }
    context.imageSmoothingEnabled = false
    context.drawImage(source, 0, 0, PNG_SIZE, PNG_SIZE)
    output.toBlob((blob) => {
      if (!blob) {
        toast.error('Could not create the PNG file.')
        return
      }
      const objectUrl = URL.createObjectURL(blob)
      triggerDownload(objectUrl, `${fileBaseName(title)}.png`)
      setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
    }, 'image/png')
  }

  const serializeSvg = (): string | null => {
    const svg = svgRef.current
    if (!svg) return null
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.removeAttribute('class')
    return new XMLSerializer().serializeToString(clone)
  }

  const downloadSvg = () => {
    const markup = serializeSvg()
    if (!markup) {
      toast.error('The QR code is not ready yet. Please try again.')
      return
    }
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${markup}`], { type: 'image/svg+xml' })
    const objectUrl = URL.createObjectURL(blob)
    triggerDownload(objectUrl, `${fileBaseName(title)}.svg`)
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
  }

  const print = () => {
    const svg = svgRef.current
    if (!svg) {
      toast.error('The QR code is not ready yet. Please try again.')
      return
    }
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.title = 'Print QR code'
    iframe.className = 'pointer-events-none fixed right-0 bottom-0 size-0 border-0 opacity-0'
    document.body.appendChild(iframe)

    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win) {
      iframe.remove()
      toast.error('Printing is not available in this browser.')
      return
    }

    // Build the card with DOM APIs (textContent), so the title is never parsed as HTML
    doc.title = `${title} - QR code`
    const styleEl = doc.createElement('style')
    styleEl.textContent = PRINT_CSS
    doc.head.appendChild(styleEl)

    const card = doc.createElement('main')
    card.className = 'card'
    const heading = doc.createElement('h1')
    heading.textContent = title
    const qr = doc.importNode(svg, true)
    qr.removeAttribute('class')
    qr.setAttribute('width', String(PRINT_SIZE))
    qr.setAttribute('height', String(PRINT_SIZE))
    const cta = doc.createElement('p')
    cta.className = 'cta'
    cta.textContent = 'Scan to leave feedback'
    const link = doc.createElement('p')
    link.className = 'url'
    link.textContent = shortUrl(url)
    card.append(heading, qr, cta, link)
    doc.body.appendChild(card)

    let removed = false
    const cleanup = () => {
      if (removed) return
      removed = true
      iframe.remove()
    }
    win.addEventListener('afterprint', () => setTimeout(cleanup, 0))
    // Fallback for browsers that never fire afterprint
    setTimeout(cleanup, 60_000)
    win.focus()
    win.print()
  }

  return (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <div className="rounded-2xl border bg-white p-4 shadow-sm">
        <QRCodeSVG
          ref={svgRef}
          value={url}
          level={QR_LEVEL}
          marginSize={QR_MARGIN}
          size={192}
          title={`QR code for ${shortUrl(url)}`}
          className="size-44 sm:size-48"
        />
      </div>
      {/* Hidden high-resolution canvas used only for the PNG download */}
      <div className="hidden" aria-hidden="true">
        <QRCodeCanvas ref={canvasRef} value={url} level={QR_LEVEL} marginSize={QR_MARGIN} size={PNG_SIZE} />
      </div>
      <div className="text-center">
        <p className="text-sm font-medium">Scan to leave feedback</p>
        <p className="font-mono text-xs break-all text-muted-foreground" data-testid="qr-short-url">
          {shortUrl(url)}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={downloadPng}>
          <Download aria-hidden="true" />
          <span className="sr-only">Download</span> PNG
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={downloadSvg}>
          <FileCode2 aria-hidden="true" />
          <span className="sr-only">Download</span> SVG
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={print}>
          <Printer aria-hidden="true" />
          Print <span className="sr-only">QR code card</span>
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Print at least 3 cm wide; about 10 cm for posters read from 1 m.
      </p>
    </div>
  )
}
