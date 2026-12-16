// Client-side PNG export of the certificate SVG. No server, no third-party service.
// Fonts and images are inlined as data URLs first (an SVG drawn into <canvas> cannot load external resources).
import { CERT_H, CERT_W } from './Certificate'

async function toDataUrl(url: string): Promise<string> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`fetch ${url} → ${r.status}`)
  const blob = await r.blob()
  return await new Promise<string>((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(String(fr.result))
    fr.onerror = () => rej(fr.error)
    fr.readAsDataURL(blob)
  })
}

const FONTS: { family: string; url: string; weight: string; style: string }[] = [
  { family: 'Cormorant Garamond', url: '/fonts/cormorant-garamond-var.woff2', weight: '500 700', style: 'normal' },
  { family: 'Cormorant Garamond', url: '/fonts/cormorant-garamond-italic-var.woff2', weight: '500 600', style: 'italic' },
  { family: 'JetBrains Mono', url: '/fonts/jetbrains-mono-var.woff2', weight: '400 600', style: 'normal' },
]

/** Make sure every face the certificate uses is loaded in the page before we measure/rasterise it. */
async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load("700 24px 'Cormorant Garamond'"),
      document.fonts.load("600 24px 'Cormorant Garamond'"),
      document.fonts.load("italic 500 24px 'Cormorant Garamond'"),
      document.fonts.load("400 14px 'JetBrains Mono'"),
    ])
    await document.fonts.ready
  } catch {
    /* system fonts are used instead of failing the download */
  }
}

/** Build a standalone SVG string (fonts + images inlined) from the on-page certificate. */
export async function certificateStandaloneSvg(svg: SVGSVGElement): Promise<string> {
  await fontsReady()
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(CERT_W))
  clone.setAttribute('height', String(CERT_H))
  clone.removeAttribute('class')
  clone.removeAttribute('style')
  // Entrance animations are CSS-only: strip them so the PNG is always the finished certificate.
  clone.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class'))
  clone.querySelectorAll('[data-final]').forEach((el) => {
    const t = Array.from(el.childNodes).find((n) => n.nodeType === 3)
    if (t) t.textContent = el.getAttribute('data-final')
  })

  const css = (
    await Promise.all(
      FONTS.map(async (f) => {
        try {
          const data = await toDataUrl(f.url)
          return `@font-face{font-family:'${f.family}';src:url(${data}) format('woff2');font-weight:${f.weight};font-style:${f.style}}`
        } catch {
          return '' // falls back to system fonts rather than failing the download
        }
      }),
    )
  ).join('')
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
  style.textContent = css
  clone.insertBefore(style, clone.firstChild)

  await Promise.all(
    Array.from(clone.querySelectorAll('image')).map(async (img) => {
      const href = img.getAttribute('href') ?? ''
      if (!href || href.startsWith('data:')) return
      try {
        img.setAttribute('href', await toDataUrl(href))
      } catch {
        img.remove() // never taint the canvas with an un-inlinable image
      }
    }),
  )
  return new XMLSerializer().serializeToString(clone)
}

/** Render the certificate to a PNG blob at `scale`x (default 2x = 1120 × 1496). */
export async function renderCertificatePng(svg: SVGSVGElement, scale = 2): Promise<Blob> {
  const xml = await certificateStandaloneSvg(svg)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'sync'
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = CERT_W * scale
    canvas.height = CERT_H * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not available in this browser')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function downloadCertificatePng(svg: SVGSVGElement, filename: string, scale = 2): Promise<Blob> {
  const blob = await renderCertificatePng(svg, scale)
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 10_000)
  return blob
}
