import { describe, expect, test } from 'vitest'
import stories from '../../public/data/stories.json'
import roster from '../../public/data/opponents.json'
import { validateRaceData } from '../../src/race/data'

describe('race data', () => {
  test('accepts and freezes the supplied content', () => {
    const data = validateRaceData(stories, roster)
    expect(data.stories).toEqual(stories)
    expect(data.opponents.filter(opponent => opponent.enabled)).toHaveLength(12)
    expect(data.warnings).toEqual([])
    expect(Object.isFrozen(data.opponents[0].fluctuation)).toBe(true)
    expect(Object.isFrozen(data.stories[0])).toBe(true)
  })

  test.each(['', ' leading', 'trailing ', 'word\tword', 'line\r\nbreak', 'curly\u2019'])(
    'rejects unsupported passage %j',
    text => expect(() => validateRaceData([{ ...stories[0], text }], roster)).toThrow('stories.json[0].text'),
  )

  test('reports the offending character and normalized offset', () => {
    expect(() => validateRaceData([{ ...stories[0], text: 'a\r\nb' }], roster)).toThrow('U+000A at offset 1')
  })

  test('keeps spaces and warns on passage length', () => {
    const data = validateRaceData([{ ...stories[0], text: 'A  b!' }], roster)
    expect(data.stories[0].text).toBe('A  b!')
    expect(data.warnings).toHaveLength(1)
  })

  test('requires at least one enabled story and unique IDs', () => {
    expect(() => validateRaceData([], roster)).toThrow('enable at least one story')
    expect(() => validateRaceData([{ ...stories[0], enabled: false }], roster)).toThrow('enable at least one story')
    expect(() => validateRaceData([stories[0], stories[0]], roster)).toThrow('unique')
    expect(() => validateRaceData([{ ...stories[0], enabled: 'true' }], roster)).toThrow('.enabled')
  })

  test('validates unique and reserved names and IDs, including disabled rows', () => {
    const add = (row: object) => validateRaceData(stories, {
      ...roster, opponents: [...roster.opponents, { ...roster.opponents[0], id: 'extra', enabled: false, ...row }],
    })
    expect(() => add({ name: ' JACE ' })).toThrow('unique')
    expect(() => add({ name: 'Jersey Jerry' })).toThrow('reserved')
    expect(() => add({ id: 'player', name: 'Extra' })).toThrow('reserved')
    expect(() => add({ id: 'jace', name: 'Extra' })).toThrow('unique')
    expect(() => add({ name: 'Extra', wpmMin: -10 })).toThrow('.wpmMin')
  })

  test('checks numerical bounds, the enabled pool and excessive CPU work', () => {
    const set = (patch: object) => validateRaceData(stories, { ...roster, ...patch })
    expect(() => set({ opponents: [] })).toThrow('enable at least four casual opponents')
    expect(() => set({ opponents: roster.opponents.slice(0, 11) })).toThrow('enable at least four cdl opponents')
    expect(() => set({ opponents: roster.opponents.map(row => ({ ...row, difficulty: 'pro' })) })).toThrow('.difficulty')
    expect(() => set({ difficultyMultipliers: { casual: 1 } })).toThrow('remove this setting')
    expect(() => set({
      defaultFluctuation: { ...roster.defaultFluctuation, transitionSeconds: 100 },
    })).toThrow('transitionSeconds must be ≤ intervalMinSeconds')
    expect(() => set({
      defaultFluctuation: { ...roster.defaultFluctuation, multiplierMin: 0.00001 },
    })).toThrow('10,000 segments')
    expect(() => set({
      opponents: roster.opponents.map(opponent => ({ ...opponent, wpmMin: 1000 })),
    })).toThrow('wpmMax')
  })

  test('applies a partial override and rejects mistyped keys', () => {
    const first = roster.opponents[0]
    const withOverride = (fluctuation: object) => validateRaceData(stories, {
      ...roster, opponents: [{ ...first, fluctuation }, ...roster.opponents.slice(1)],
    })
    expect(withOverride({ multiplierMin: 0.85 }).opponents[0].fluctuation).toEqual({
      ...roster.defaultFluctuation, multiplierMin: 0.85,
    })
    expect(() => withOverride({ multiplierMax: null })).toThrow('positive')
    expect(() => withOverride({ multiplierMx: 2 })).toThrow('unknown fluctuation setting')
  })
})
