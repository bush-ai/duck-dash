import { expect, test } from '@playwright/test'

test('plays a complete keyboard race with correction, pause, ranked results and replay', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.route('**/data/stories.json', route => route.fulfill({ json: [
    { id: 'start', title: 'The Start', text: 'Jerry takes the lead.', enabled: true },
    { id: 'finish', title: 'The Finish', text: 'Yellow ducks race.', enabled: true },
  ] }))
  // Software rendering is slow, so keep the scene small.
  await page.setViewportSize({ width: 480, height: 480 })
  await page.goto('./')
  const viewport = page.getByTestId('race-viewport')
  const start = page.getByRole('button', { name: 'Start race' })
  await expect(start).toBeEnabled({ timeout: 15_000 })
  await expect(viewport).toHaveAttribute('data-draw-calls', /^[1-9]\d*$/)
  await page.getByRole('radio', { name: 'Casual' }).check()
  await start.click()
  const field = page.getByRole('textbox', { name: 'Type the race passage' })
  await expect(field).toBeFocused()
  await expect(page.getByTestId('countdown')).toBeVisible()

  const passage = page.getByTestId('passage')
  const text = (await passage.textContent())!
  const heading = await page.locator('.typing-heading h1').textContent()
  await page.keyboard.type(text[0])
  await expect(passage.locator('.matched')).toHaveCount(0)

  // GO! shows too briefly to rely on when frames are slow, so wait for the countdown to clear.
  await expect(page.getByTestId('countdown')).toHaveCount(0, { timeout: 15_000 })
  await field.evaluate(element => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'Pasted text')
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true, bubbles: true }))
    element.dispatchEvent(new InputEvent('beforeinput', {
      inputType: 'insertFromPaste', data: 'Pasted text', cancelable: true, bubbles: true,
    }))
  })
  await expect(passage.locator('.matched')).toHaveCount(0)
  await page.keyboard.type(text[0])
  const wrong = text[1] === 'z' ? 'x' : 'z'
  await page.keyboard.type(wrong.repeat(2))
  await expect(page.getByText('Try again. Type')).toBeVisible()
  await expect(passage.locator('.matched')).toHaveCount(1)
  await page.keyboard.type(text[1])
  await expect(passage.locator('.matched')).toHaveCount(2)

  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Race paused' })).toBeVisible()
  const time = await page.locator('.hud-time strong').textContent()
  await page.keyboard.type('wrong')
  await expect(page.locator('.hud-time strong')).toHaveText(time!)
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(field).toBeFocused()
  await expect(passage.locator('.matched')).toHaveCount(2)

  await page.keyboard.type(text.slice(2))
  const standings = page.getByRole('table', { name: 'Final standings' })
  await expect(standings.getByRole('row')).toHaveCount(6)
  await expect(standings.locator('.you')).toContainText('Jerry')
  await expect(page.getByRole('heading', { name: /^#[1-5] SEED/ })).toBeFocused()
  await expect(page.locator('.result-stats strong').nth(1)).toHaveText(Math.round(text.length / (text.length + 2) * 100) + '%')
  expect(errors).toEqual([])

  await page.getByRole('button', { name: 'Race again' }).click()
  await expect(page.locator('.typing-heading h1')).not.toHaveText(heading!)
  await expect(page.getByTestId('countdown')).toBeVisible()
  await expect(passage.locator('.matched')).toHaveCount(0)
})

test('opens both review models and supports all requested angles', async ({ page }) => {
  const assets: string[] = []
  page.on('response', response => {
    if (/\/(duck|jerry)-[^/]*\.glb$/.test(response.url()) && response.ok()) assets.push(response.url())
  })
  await page.goto('./?models')
  await expect(page.getByRole('heading', { name: 'Model review' })).toBeVisible()
  await expect(page.locator('.studio canvas')).toBeVisible()
  await expect.poll(() => new Set(assets).size).toBe(2)
  for (const model of ['Standard duck', 'Jerry on duck']) {
    await page.getByRole('button', { name: model }).click()
    for (const angle of ['Front', 'Side', 'Rear', 'Three-quarter']) {
      const control = page.getByRole('button', { name: angle, exact: true })
      await control.click()
      await expect(control).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByLabel(model + ' · ' + angle)).toBeVisible()
    }
  }
})
