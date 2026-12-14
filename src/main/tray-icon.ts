import { nativeImage, type NativeImage } from 'electron'
import { crc32, deflateSync } from 'node:zlib'

/**
 * The tray icon, drawn in code like the pet (no image files): a little blob with two eyes.
 * On macOS it's a black "template" image so the menu bar can tint it for light/dark mode.
 */
export function trayIcon(): NativeImage {
  const mac = process.platform === 'darwin'
  const base = mac ? 18 : 16
  const image = nativeImage.createFromBuffer(blobPng(base, mac), { scaleFactor: 1 })
  image.addRepresentation({ scaleFactor: 2, buffer: blobPng(base * 2, mac) })
  if (mac) image.setTemplateImage(true)
  return image
}

type Rgba = [number, number, number, number]

/** Rasterise the blob with 4x4 supersampling for smooth edges, then encode as PNG. */
function blobPng(size: number, template: boolean): Buffer {
  const SS = 4
  const px = Buffer.alloc(size * size * 4)
  const cx = size / 2
  const cy = size * 0.58
  const rx = size * 0.46
  const ry = size * 0.46
  const bottom = size * 0.93
  const border = Math.max(1, size * 0.085)
  const eyes = [cx - size * 0.15, cx + size * 0.15]
  const eyeY = size * 0.55
  const eyeRx = size * 0.075
  const eyeRy = size * 0.1

  const sample = (x: number, y: number): Rgba | null => {
    if (y > bottom) return null
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    if (d > 1) return null
    for (const ex of eyes) {
      if (((x - ex) / eyeRx) ** 2 + ((y - eyeY) / eyeRy) ** 2 <= 1) {
        if (template) return null // holes in the silhouette
        const shine = ((x - ex + eyeRx * 0.35) / (eyeRx * 0.4)) ** 2 + ((y - eyeY + eyeRy * 0.4) / (eyeRy * 0.35)) ** 2 <= 1
        return shine ? [255, 255, 255, 255] : [22, 30, 66, 255]
      }
    }
    if (template) return [0, 0, 0, 255]
    const inner = ((x - cx) / (rx - border)) ** 2 + ((y - cy) / (ry - border)) ** 2 <= 1 && y <= bottom - border
    if (!inner) return [25, 72, 170, 255] // outline
    const t = Math.min(1, Math.max(0, (y - (cy - ry)) / (bottom - (cy - ry))))
    // Light sky blue at the top to a deeper blue at the bottom, like the idle pet.
    return [Math.round(150 - 80 * t), Math.round(215 - 60 * t), 255, 255]
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS)
          if (!c) continue
          r += c[0] * c[3]
          g += c[1] * c[3]
          b += c[2] * c[3]
          a += c[3]
        }
      }
      const i = (y * size + x) * 4
      if (a > 0) {
        px[i] = Math.round(r / a)
        px[i + 1] = Math.round(g / a)
        px[i + 2] = Math.round(b / a)
      }
      px[i + 3] = Math.round(a / (SS * SS))
    }
  }
  return encodePng(size, size, px)
}

function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}
