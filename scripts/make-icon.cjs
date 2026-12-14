// Renders the icon page (scripts/icon, built into out/icon) in a hidden Electron window and writes
// resources/icon.png (1024), icon.ico (Windows) and icon.icns (macOS). Run with: npm run icon
const { app, BrowserWindow, nativeImage } = require('electron')
const { writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')

const pngAt = (image, size) => image.resize({ width: size, height: size, quality: 'best' }).toPNG()

/** .ico with PNG entries (fine on Windows Vista and later). */
function ico(image, sizes) {
  const pngs = sizes.map((s) => pngAt(image, s))
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  sizes.forEach((s, i) => {
    const e = 6 + i * 16
    header.writeUInt8(s >= 256 ? 0 : s, e) // 0 means 256
    header.writeUInt8(s >= 256 ? 0 : s, e + 1)
    header.writeUInt16LE(1, e + 4) // colour planes
    header.writeUInt16LE(32, e + 6) // bits per pixel
    header.writeUInt32LE(pngs[i].length, e + 8)
    header.writeUInt32LE(offset, e + 12)
    offset += pngs[i].length
  })
  return Buffer.concat([header, ...pngs])
}

/** .icns with PNG entries: [OSType, pixel size]. */
function icns(image) {
  const types = [
    ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256],
    ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]
  ]
  const chunks = types.map(([type, size]) => {
    const png = pngAt(image, size)
    const head = Buffer.alloc(8)
    head.write(type, 0, 'ascii')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const body = Buffer.concat(chunks)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'ascii')
  head.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([head, body])
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 600, height: 600, webPreferences: { offscreen: true } })
  const seed = process.env.ICON_SEED || '1'
  await win.loadFile(join(__dirname, '../out/icon/index.html'), { hash: seed })
  let data = ''
  for (let i = 0; i < 50 && !data; i++) {
    data = await win.webContents.executeJavaScript('window.iconPng || ""')
    if (!data) await new Promise((r) => setTimeout(r, 100))
  }
  if (!data) throw new Error('The icon page did not draw')
  const png = Buffer.from(data.split(',')[1], 'base64')

  if (process.env.ICON_OUT) {
    writeFileSync(process.env.ICON_OUT, png) // just a preview (used to pick the seed)
    console.log('Wrote', process.env.ICON_OUT)
    return app.quit()
  }

  const out = join(__dirname, '../resources')
  mkdirSync(out, { recursive: true })
  const full = nativeImage.createFromBuffer(png)
  // macOS icons keep the standard padding around the tile; Windows icons fill the square.
  const tile = full.crop({ x: 92, y: 92, width: 840, height: 840 })
  writeFileSync(join(out, 'icon.png'), png)
  writeFileSync(join(out, 'icon.ico'), ico(tile, [16, 24, 32, 48, 64, 128, 256]))
  writeFileSync(join(out, 'icon.icns'), icns(full))
  console.log('Wrote resources/icon.png, icon.ico and icon.icns')
  app.quit()
})
