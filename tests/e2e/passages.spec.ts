import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type storySeed from '../../public/data/stories.json'

const stories: typeof storySeed = JSON.parse(readFileSync(new URL('../../public/data/stories.json', import.meta.url), 'utf8'))

test('offers every passage and never repeats one back to back, even after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 480 })
  const loaded = page.waitForResponse('**/data/stories.json')
  await page.goto('./')
  expect(await (await loaded).json()).toEqual(stories)
  const titles = stories.map(story => story.title)

  const played: string[] = []
  for (let i = 0; i < 6; i++) {
    if (i > 0) await page.reload()
    await page.getByRole('button', { name: 'Start race' }).click({ timeout: 15_000 })
    const title = (await page.locator('.typing-heading h1').textContent())!
    expect(titles).toContain(title)
    expect(title).not.toBe(played.at(-1))
    played.push(title)
  }
})
