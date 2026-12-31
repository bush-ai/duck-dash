import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const text = 'Duck!'

async function race(page: Page, button: string, waitMs: number) {
  await page.getByRole('button', { name: button }).click({ timeout: 15_000 })
  // GO! shows too briefly to rely on when frames are slow, so wait for the countdown to clear.
  await expect(page.getByTestId('countdown')).toBeVisible()
  await expect(page.getByTestId('countdown')).toHaveCount(0, { timeout: 15_000 })
  await page.waitForTimeout(waitMs)
  await page.keyboard.type(text)
  await expect(page.getByRole('table', { name: 'Final standings' })).toBeVisible({ timeout: 15_000 })
}

// Close finishes print extra decimals, so compare to the hundredth.
async function yourTime(page: Page) {
  return (await page.locator('.result-stats strong').nth(2).textContent())!.slice(0, 7)
}

test('saves a personal best, survives a reload and only replaces it with a faster time', async ({ page }) => {
  // Software rendering is slow, and this test is about saved times, so keep the scene small.
  await page.setViewportSize({ width: 480, height: 480 })
  await page.route('**/data/stories.json', route => route.fulfill({ json: [{ id: 'one', title: 'One', text, enabled: true }] }))
  await page.goto('./')
  const best = page.getByTestId('personal-best')

  await race(page, 'Start race', 3000)
  await expect(best).toContainText('First finish')
  const firstTime = await yourTime(page)

  await page.reload()
  await race(page, 'Start race', 0)
  await expect(best).toContainText('New personal best')
  await expect(best).toContainText(firstTime)
  const bestTime = await yourTime(page)

  await race(page, 'Race again', 3000)
  await expect(best).toContainText('Personal best: ' + bestTime)
})
