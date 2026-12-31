import { describe, expect, it } from 'vitest'
import { Records } from '../../src/app/records'

const story = { id: 'a', title: 'A', enabled: true, text: 'Yellow ducks race.' }

function memory(initial: string | null = null) {
  let value = initial
  return { getItem: () => value, setItem: (_: string, next: string) => { value = next }, read: () => value }
}

describe('personal bests', () => {
  it('keeps the fastest time across sessions', () => {
    const store = memory()
    expect(new Records(() => store).finish('casual', story, 5000)).toEqual({ previousMs: null, isBest: true, saved: true })
    expect(new Records(() => store).finish('casual', story, 4000)).toEqual({ previousMs: 5000, isBest: true, saved: true })
    expect(new Records(() => store).finish('casual', story, 4500)).toEqual({ previousMs: 4000, isBest: false, saved: true })
    expect(new Records(() => store).finish('casual', story, 4100).previousMs).toBe(4000)
  })

  it('does not count a tie as a new best', () => {
    const records = new Records(() => memory())
    records.finish('casual', story, 5000)
    expect(records.finish('casual', story, 5000).isBest).toBe(false)
  })

  it('separates difficulties, stories and edited text', () => {
    const store = memory()
    const records = new Records(() => store)
    records.finish('casual', story, 5000)
    expect(records.finish('cdl', story, 9000).previousMs).toBeNull()
    expect(records.finish('casual', { ...story, id: 'b' }, 9000).previousMs).toBeNull()
    expect(records.finish('casual', { ...story, text: 'Yellow ducks race!' }, 9000)).toMatchObject({ previousMs: null, isBest: true })
    expect(records.finish('cdl', story, 9500).previousMs).toBe(9000)
  })

  it.each(['not json', 'null', '[]', '{"casual:a":null}', '{"casual:a":{"text":"Yellow ducks race.","ms":-1}}'])(
    'recovers from damaged data: %s', raw => {
      const store = memory(raw)
      expect(new Records(() => store).finish('casual', story, 5000)).toEqual({ previousMs: null, isBest: true, saved: true })
      expect(JSON.parse(store.read()!)['casual:a'].ms).toBe(5000)
    })

  it('falls back to this session when storage is blocked or full', () => {
    const blocked = new Records(() => { throw new Error('blocked') })
    expect(blocked.finish('casual', story, 5000)).toEqual({ previousMs: null, isBest: true, saved: false })
    expect(blocked.finish('casual', story, 6000)).toEqual({ previousMs: 5000, isBest: false, saved: false })
    const full = new Records(() => ({ getItem: () => null, setItem: () => { throw new Error('quota') } }))
    expect(full.finish('casual', story, 5000).saved).toBe(false)
  })
})
