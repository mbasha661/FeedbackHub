import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { publicFormUrl } from '@/services/api'

const encoded: string[] = []

vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => {
    encoded.push(value)
    return <svg data-testid="qr-svg" />
  },
  QRCodeCanvas: ({ value }: { value: string }) => {
    encoded.push(value)
    return <canvas data-testid="qr-canvas" />
  },
}))

// Imported after the mock is registered
const { QrCodePanel } = await import('@/components/share/QrCodePanel')

const SECRET = 'super-secret-manage-token'

describe('QrCodePanel', () => {
  it('encodes only the public URL, never a manage token', () => {
    encoded.length = 0
    const { container } = render(<QrCodePanel slug="abc123XYZ0" title="Café Luna" status="published" />)

    expect(encoded.length).toBeGreaterThanOrEqual(2) // display SVG + hidden PNG canvas
    for (const value of encoded) {
      expect(value).toBe(publicFormUrl('abc123XYZ0'))
      expect(value).not.toMatch(/token|manage/i)
      expect(value).not.toContain(SECRET)
    }
    expect(container.innerHTML).not.toContain(SECRET)
    expect(screen.getByTestId('qr-short-url')).toHaveTextContent(publicFormUrl('abc123XYZ0').replace(/^https?:\/\//, ''))
    expect(screen.getByRole('button', { name: /download png/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /download svg/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /print/i })).toBeInTheDocument()
  })

  it('asks to publish first for drafts and renders no QR code', () => {
    encoded.length = 0
    render(<QrCodePanel slug="abc123XYZ0" title="Draft" status="draft" />)
    expect(screen.getByText('Publish to get a QR code')).toBeInTheDocument()
    expect(screen.queryByTestId('qr-svg')).not.toBeInTheDocument()
    expect(encoded).toHaveLength(0)
  })
})
