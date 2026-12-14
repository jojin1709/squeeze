export type SqueezedImage = {
  beforeBytes: number
  afterBytes: number
  origWidth: number
  origHeight: number
  width: number
  height: number
  downloadBlob: Blob
  pngBlob: Blob
  ext: 'webp' | 'jpg'
  previewUrl: string
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality))
}

export async function squeezeImage(file: Blob, maxDim = 1280): Promise<SqueezedImage> {
  const bitmap = await createImageBitmap(file)
  try {
    const origWidth = bitmap.width
    const origHeight = bitmap.height
    const scale = Math.min(1, maxDim / Math.max(origWidth, origHeight))
    const width = Math.max(1, Math.round(origWidth * scale))
    const height = Math.max(1, Math.round(origHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, width, height)

    const webp = await toBlob(canvas, 'image/webp', 0.82)
    const useWebp = Boolean(webp && webp.type === 'image/webp')
    const downloadBlob = useWebp ? webp! : (await toBlob(canvas, 'image/jpeg', 0.82))!
    const pngBlob = (await toBlob(canvas, 'image/png'))!

    return {
      beforeBytes: file.size,
      afterBytes: downloadBlob.size,
      origWidth,
      origHeight,
      width,
      height,
      downloadBlob,
      pngBlob,
      ext: useWebp ? 'webp' : 'jpg',
      previewUrl: URL.createObjectURL(downloadBlob),
    }
  } finally {
    bitmap.close()
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export async function createSampleScreenshot(): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#18181b'
  ctx.fillRect(0, 0, 1600, 900)
  ctx.fillStyle = '#27272a'
  ctx.fillRect(48, 48, 1504, 804)
  ctx.fillStyle = '#ef4444'
  ctx.font = 'bold 34px monospace'
  ctx.fillText('Build Failed: Rollup could not resolve "missing-ui-kit"', 96, 140)
  ctx.fillStyle = '#a1a1aa'
  ctx.font = '24px monospace'
  for (let i = 0; i < 14; i++) {
    ctx.fillText(`  at ModuleResolver.resolve (vite/dist/node/chunks/dep.js:${49120 + i}:15)`, 96, 210 + i * 42)
  }
  const blob = (await toBlob(canvas, 'image/png'))!
  return new File([blob], 'sample-error.png', { type: 'image/png' })
}
