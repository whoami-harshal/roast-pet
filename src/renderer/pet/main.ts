const info = document.getElementById('info')!
const button = document.getElementById('open-settings')!

button.addEventListener('click', () => window.roastPet.openSettings())

window.roastPet.getAppInfo().then(({ name, version, platform }) => {
  info.textContent = `${name} v${version} · ${platform}`
})
