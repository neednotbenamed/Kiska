import { useState } from 'react'

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generatePaperGrainTile(): string | null {
  if (typeof document === 'undefined') return null
  const width = 320
  const height = 180
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const image = ctx.createImageData(width, height)
  const data = image.data
  const rand = createMulberry32(0x4b49534b)

  for (let i = 0; i < data.length; i += 4) {
    const n = Math.floor(rand() * 255)
    data[i] = n
    data[i + 1] = Math.max(0, n - 4)
    data[i + 2] = Math.max(0, n - 12)
    data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

/**
 * Deterministic cotton-paper grain texture generated once onto an offscreen
 * 320x180 canvas and tiled quietly behind Warm Alabaster surfaces.
 */
export function PaperGrainOverlay() {
  const [tileUrl] = useState<string | null>(() => generatePaperGrainTile())

  if (!tileUrl) return null

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-[0.016] mix-blend-multiply"
      style={{
        backgroundImage: `url(${tileUrl})`,
        backgroundRepeat: 'repeat',
        backgroundSize: '320px 180px',
      }}
    />
  )
}
