import { describe, expect, it } from 'vitest'
import { bankSection, bankSections, lampX, OPENING_END, PAST_FINISH, SECTION_LENGTH } from '../../src/scene/bank'
import type { Planting } from '../../src/scene/bank'

const all = (planting: Planting) => Object.values(planting).flat()

describe('downriver bank', () => {
  // 4 to 75 words and beyond, at 0.4 course units per character.
  it.each([8, 40, 99.6, 180, 400])('reaches past the finish of a course %d long without gaps', length => {
    const sections = bankSections(length)
    const end = length + PAST_FINISH - 2
    const rocks = sections.flatMap(section => section.boulder_01.filter(([, , z]) => z > -10).map(([x]) => x)).sort((a, b) => a - b)
    const stops = [OPENING_END, ...rocks, end]
    for (let i = 1; i < stops.length; i++) expect(stops[i] - stops[i - 1]).toBeLessThan(5.5)
    for (const [x] of sections.flatMap(all)) {
      expect(x).toBeGreaterThanOrEqual(OPENING_END)
      expect(x).toBeLessThanOrEqual(end)
    }
  })

  it('is the same on every visit, but no two stretches match', () => {
    const shapes = Array.from({ length: 20 }, (_, index) => {
      expect(bankSection(index)).toEqual(bankSection(index))
      return JSON.stringify(all(bankSection(index)).map(([x, ...rest]) => [(x - index * SECTION_LENGTH).toFixed(3), ...rest]))
    })
    expect(new Set(shapes).size).toBe(20)
  })

  it('keeps scenery on the bank, clear of the lanes', () => {
    for (let index = 0; index < 20; index++) {
      for (const [, , z] of all(bankSection(index))) expect(z).toBeLessThan(-9.4)
    }
  })

  it('spaces lamps so three lights can cover the course', () => {
    for (let i = 0; i < 30; i++) expect(lampX(i + 3) - lampX(i)).toBeGreaterThan(40)
  })
})
