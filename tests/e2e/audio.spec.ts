import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// `heard` is how much had played when it stopped, by the audio clock. That clock can lag real time on a busy machine.
interface Song { start: number; offset: number; stopped: number | null; heard: number }
type Probe = Window & { songs: Song[]; beeps: number[]; loudness: () => number; goAt: number | null; ready: boolean }

// Watches what the page really plays, and measures the sound on its way to the speakers.
async function listen(page: Page) {
  await page.addInitScript(() => {
    const probe = window as unknown as Probe
    probe.songs = []; probe.beeps = []; probe.loudness = () => 0; probe.goAt = null; probe.ready = false
    const decode = OfflineAudioContext.prototype.decodeAudioData
    OfflineAudioContext.prototype.decodeAudioData = async function (...args) {
      const decoded = await decode.apply(this, args)
      probe.ready = true
      return decoded
    }
    const { start, stop } = AudioBufferSourceNode.prototype
    const live = new WeakMap<AudioNode, Song & { at: number }>()
    AudioBufferSourceNode.prototype.start = function (at = 0, offset = 0) {
      const song = { start: performance.now() + (at - this.context.currentTime) * 1000, offset, stopped: null, heard: 0, at }
      live.set(this, song); probe.songs.push(song)
      return start.call(this, at, offset)
    }
    AudioBufferSourceNode.prototype.stop = function (at) {
      const song = live.get(this)
      if (song) {
        song.stopped = performance.now()
        song.heard = this.context.currentTime - song.at
      }
      return stop.call(this, at)
    }
    const beep = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (at) { probe.beeps.push(this.frequency.value); return beep.call(this, at) }
    const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] === this.context.destination) {
        const meter = this.context.createAnalyser()
        meter.fftSize = 8192
        connect.call(this, meter)
        probe.loudness = () => {
          const samples = new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(samples)
          return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
        }
      }
      return connect.apply(this, args)
    } as typeof AudioNode.prototype.connect
    let counting = false
    new MutationObserver(() => {
      const shown = !!document.querySelector('[data-testid=countdown]')
      if (counting && !shown) probe.goAt = performance.now()
      counting = shown
    }).observe(document, { subtree: true, childList: true })
  })
}

const songs = (page: Page) => page.evaluate(() => (window as unknown as Probe).songs)
const loudness = (page: Page) => page.evaluate(() => (window as unknown as Probe).loudness())

async function open(page: Page) {
  await page.route('**/data/stories.json', route => route.fulfill({ json: [
    { id: 'one', title: 'One', text: 'Ducks race.', enabled: true },
  ] }))
  // Software rendering is slow, so keep the scene small.
  await page.setViewportSize({ width: 480, height: 480 })
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Start race' })).toBeEnabled({ timeout: 15_000 })
}

async function go(page: Page) {
  await expect(page.getByTestId('countdown')).toBeVisible()
  await expect(page.getByTestId('countdown')).toHaveCount(0, { timeout: 15_000 })
}

test('plays the song from GO, follows pause and volume, and never overlaps on replay', async ({ page }) => {
  await listen(page)
  const song = page.waitForResponse(/\/duck-dash\/assets\/game-song-[^/]+\.mp3$/)
  await open(page)
  expect((await song).ok()).toBe(true)
  const mute = page.getByRole('button', { name: /mute$/ })
  const arrow = page.getByRole('button', { name: 'Volume slider' })
  const volume = page.getByRole('slider', { name: 'Volume' })
  await expect(volume).toBeHidden()
  // Keyboard: the arrow opens onto the slider, and Escape goes back.
  await arrow.press('Enter')
  await expect(volume).toBeFocused()
  await expect(volume).toHaveValue('50')
  await page.keyboard.press('Escape')
  await expect(volume).toBeHidden()
  await expect(arrow).toBeFocused()

  await expect.poll(() => page.evaluate(() => (window as unknown as Probe).ready), { timeout: 20_000 }).toBe(true)
  await page.getByRole('button', { name: 'Start race' }).click()
  await go(page)
  const [first] = await songs(page)
  const goAt = await page.evaluate(() => (window as unknown as Probe).goAt!)
  expect(first.offset).toBe(0)
  // The screen refreshes every 100 ms, so the word GO can trail the song slightly.
  expect(goAt - first.start).toBeGreaterThan(-60)
  expect(goAt - first.start).toBeLessThan(600)
  // The first beep is skipped if audio wakes up too late for it, as it can on a slow machine.
  expect((await page.evaluate(() => (window as unknown as Probe).beeps)).slice(-3)).toEqual([660, 660, 880])
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.005)

  // Mouse changes apply during the race without pausing it or losing the typing field.
  const field = page.getByRole('textbox', { name: 'Type the race passage' })
  await mute.click()
  await expect(mute).toContainText('Muted')
  await expect.poll(() => loudness(page)).toBeLessThan(0.0001)
  await expect(field).toBeFocused()
  await mute.click()
  await arrow.click()
  await expect(page.locator('.sound-popover output')).toHaveText('50%')
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.005)
  const box = (await volume.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x - 20, box.y + box.height / 2, { steps: 4 })
  await expect.poll(() => loudness(page)).toBeLessThan(0.0001)
  await page.mouse.up()
  await expect(volume).toHaveValue('0')
  await expect(mute).toContainText('Muted')
  await mute.click()
  await expect(volume).toHaveValue('50')
  await expect(field).toBeFocused()
  await page.keyboard.type('Du')
  await expect(page.getByTestId('passage').locator('.matched')).toHaveCount(2)

  // The first Escape only closes the slider. The next one pauses.
  await page.keyboard.press('Escape')
  await expect(volume).toBeHidden()
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Race paused' })).toBeVisible()
  const paused = (await songs(page))[0]
  expect(paused.stopped).not.toBeNull()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect.poll(async () => (await songs(page)).length).toBe(2)
  const resumed = (await songs(page))[1]
  expect(paused.heard).toBeGreaterThan(0.3)
  expect(Math.abs(resumed.offset - paused.heard)).toBeLessThan(0.05)

  await page.keyboard.type('cks race.')
  await expect(page.getByRole('table', { name: 'Final standings' })).toBeVisible()
  expect((await songs(page)).every(({ stopped }) => stopped !== null)).toBe(true)

  for (let count = 3; count <= 4; count++) {
    await page.getByRole('button', { name: count === 3 ? 'Race again' : 'Start race' }).click()
    await go(page)
    const all = await songs(page)
    expect(all).toHaveLength(count)
    expect(all[count - 1].offset).toBe(0)
    expect(all.filter(({ stopped }) => stopped === null)).toHaveLength(1)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Main menu' }).click()
    expect((await songs(page)).every(({ stopped }) => stopped !== null)).toBe(true)
  }
})

test('remembers mute and volume after a refresh', async ({ page }) => {
  await open(page)
  const mute = page.getByRole('button', { name: /mute$/ })
  const arrow = page.getByRole('button', { name: 'Volume slider' })
  await arrow.click()
  await page.getByRole('slider', { name: 'Volume' }).fill('35')
  await page.getByRole('heading', { name: 'Type to race' }).click()
  await expect(page.getByRole('slider', { name: 'Volume' })).toBeHidden()
  await mute.click()
  await page.reload()
  await expect(mute).toContainText('Muted')
  await mute.click()
  await arrow.click()
  await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('35')
})

for (const [name, breakAudio] of [
  ['the song is missing', (page: Page) => page.route('**/*.mp3', route => route.abort())],
  ['the browser has no audio', (page: Page) => page.addInitScript(() => {
    window.AudioContext = class { constructor() { throw new Error('No audio device') } } as unknown as typeof AudioContext
  })],
] as const) {
  test('still races when ' + name, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await breakAudio(page)
    await open(page)
    await page.getByRole('button', { name: 'Start race' }).click()
    await go(page)
    await page.keyboard.type('Ducks race.')
    await expect(page.getByRole('table', { name: 'Final standings' })).toBeVisible()
    expect(errors).toEqual([])
  })
}
