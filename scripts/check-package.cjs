// Checks a packaged app for the native parts it can't work without. Run after electron-builder:
//   node scripts/check-package.cjs
// The build "succeeds" even when these are missing (e.g. npm didn't run get-windows' install
// script), but then the pet records no activity at all. In the release workflow a failure here
// stops the release from being published.
const { existsSync, readdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')

const version = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')).version
const out = join(__dirname, '../release', version)

const modules = (resources) => join(resources, 'app.asar.unpacked', 'node_modules')

/** [description, path] pairs that must exist, per packaged app folder electron-builder made. */
const apps = {
  'win-unpacked': (dir) => {
    const res = join(dir, 'resources')
    const binding = join(modules(res), 'get-windows', 'lib', 'binding')
    const win = existsSync(binding) ? readdirSync(binding).filter((d) => d.includes('win32') && d.endsWith('x64')) : []
    return [
      ['app archive', join(res, 'app.asar')],
      ['update settings', join(res, 'app-update.yml')],
      ['better-sqlite3 for Windows x64', join(modules(res), 'better-sqlite3', 'prebuilds', 'win32-x64.node')],
      ['get-windows helper for Windows x64', win.length ? join(binding, win[0], 'node-get-windows.node') : join(binding, '<missing win32 x64 folder>')]
    ]
  },
  mac: (dir) => macChecks(dir, 'x64'),
  'mac-arm64': (dir) => macChecks(dir, 'arm64')
}

function macChecks(dir, arch) {
  const res = join(dir, 'Roast Pet.app', 'Contents', 'Resources')
  return [
    ['app archive', join(res, 'app.asar')],
    ['update settings', join(res, 'app-update.yml')],
    ['app icon', join(res, 'icon.icns')],
    [`better-sqlite3 for macOS ${arch}`, join(modules(res), 'better-sqlite3', 'prebuilds', `darwin-${arch}.node`)],
    ['get-windows helper for macOS', join(modules(res), 'get-windows', 'main')]
  ]
}

if (!existsSync(out)) {
  console.error(`No build found in ${out}. Run electron-builder first.`)
  process.exit(1)
}

let checked = 0
let missing = 0
for (const [folder, checks] of Object.entries(apps)) {
  const dir = join(out, folder)
  if (!existsSync(dir)) continue
  console.log(`${folder}:`)
  for (const [what, path] of checks(dir)) {
    checked++
    const ok = existsSync(path)
    if (!ok) missing++
    console.log(`  ${ok ? 'ok     ' : 'MISSING'} ${what}${ok ? '' : `  (${path})`}`)
  }
}

if (!checked) {
  console.error(`No packaged app folder (win-unpacked, mac, mac-arm64) in ${out}.`)
  process.exit(1)
}
if (missing) {
  console.error(`\n${missing} required file(s) missing: this build would not work properly.`)
  process.exit(1)
}
console.log('\nAll native parts are in place.')
