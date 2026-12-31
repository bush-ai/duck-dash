import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type storySeed from '../../public/data/stories.json'
import type opponentSeed from '../../public/data/opponents.json'

const stories: typeof storySeed = JSON.parse(readFileSync(new URL('../../public/data/stories.json', import.meta.url), 'utf8'))
const opponents: typeof opponentSeed = JSON.parse(readFileSync(new URL('../../public/data/opponents.json', import.meta.url), 'utf8'))

async function expectMotion(page: Page, mode: string) {
  await expect(page.getByTestId('motion-status')).toHaveText(new RegExp('WebGL 2.0.*' + mode))
  const reading = page.getByTestId('motion-reading')
  await expect(reading).toBeVisible()
  const height = Number(await reading.getAttribute('data-height'))
  const calls = Number(await reading.getAttribute('data-draw-calls'))
  expect(height).toBeLessThan(0.98)
  expect(Number.isFinite(height)).toBe(true)
  expect(calls).toBeGreaterThan(0)
  await expect(page.locator('canvas')).toBeVisible()
}

test('serves the production subpath, validates data and renders a stepped Rapier mesh', async ({ page }) => {
  const requests = new Set<string>()
  const failures: string[] = []
  page.on('request', request => requests.add(request.url()))
  page.on('requestfailed', request => failures.push(request.url()))
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text())
  })
  page.on('response', response => {
    if (!response.ok() && response.status() !== 304) failures.push(response.status() + ' ' + response.url())
  })

  const response = await page.goto('./?diagnostics')
  expect(response?.ok()).toBe(true)
  await expect(page.getByRole('heading', { name: 'Jerry’s Duck Derby' })).toBeVisible()
  await expect(page.getByText(stories.length + ' enabled stories · 12 enabled opponents')).toBeVisible()
  await expect(page.getByTestId('sample-race')).toContainText('Jerry')
  await expectMotion(page, 'Rapier')
  expect(requests).toContain('http://localhost:4173/duck-dash/data/stories.json')
  expect(requests).toContain('http://localhost:4173/duck-dash/data/opponents.json')
  expect([...requests].every(url => url.startsWith('http://localhost:4173/duck-dash/'))).toBe(true)
  expect([...requests].some(url => /\.wasm(?:\?|$)/i.test(url))).toBe(false)
  expect(failures).toEqual([])
})

test('continues to draw and step springs when WebAssembly initialization rejects', async ({ page }) => {
  await page.addInitScript(() => {
    const fail = () => Promise.reject(new WebAssembly.CompileError('Forced WASM initialization failure'))
    WebAssembly.instantiate = fail
    WebAssembly.instantiateStreaming = fail
  })
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await page.goto('./?diagnostics')
  await expectMotion(page, 'Spring fallback')
  await expect(page.getByText('Forced WASM initialization failure', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})

test('reports malformed JSON and uses reloaded editable data without code changes', async ({ page }) => {
  let valid = false
  await page.route('**/data/stories.json', route => valid
    ? route.fulfill({ json: [{ ...stories[0], title: 'Edited local story' }] })
    : route.fulfill({ contentType: 'application/json', body: '{bad json' }))
  await page.route('**/data/opponents.json', route => route.fulfill({ json: {
    ...opponents,
    opponents: opponents.opponents.map(row => row.id === 'wrecks'
      ? { ...row, name: 'Edited CPU', wpmMin: 60, wpmMax: 70, fluctuation: { multiplierMax: 1.12 } } : row),
  } }))
  await page.goto('./?diagnostics')
  await expect(page.getByRole('alert')).toContainText('stories.json')
  await expect(page.getByTestId('sample-race')).toHaveCount(0)
  valid = true
  await page.getByRole('button', { name: 'Retry race data' }).click()
  await expect(page.getByText('1 enabled stories · 12 enabled opponents')).toBeVisible()
  await expect(page.getByTestId('sample-race')).toContainText('Edited local story')
  await expect(page.getByTestId('sample-race')).toContainText('Edited CPU')
})
