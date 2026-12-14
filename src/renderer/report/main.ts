import { toast } from '../common/dom'
import { drawCard } from './card'

// The daily Roast Report: a 1080×1920 card drawn on a canvas, shown scaled down,
// saved or copied as a PNG at full size.

const api = window.roastPet
const canvas = document.getElementById('card') as HTMLCanvasElement
const save = document.getElementById('save') as HTMLButtonElement
const copy = document.getElementById('copy') as HTMLButtonElement

async function init(): Promise<void> {
  const data = await api.getReport()
  await document.fonts.ready
  drawCard(canvas, data)
}

save.addEventListener('click', async () => {
  save.disabled = true
  try {
    if (await api.saveReport(canvas.toDataURL('image/png'))) toast('Saved 📸')
  } finally {
    save.disabled = false
  }
})

copy.addEventListener('click', async () => {
  copy.disabled = true
  try {
    toast((await api.copyReport(canvas.toDataURL('image/png'))) ? 'Copied! Paste it anywhere 📋' : "Couldn't copy the image")
  } finally {
    copy.disabled = false
  }
})

void init()
