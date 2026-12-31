import { describe, expect, it } from 'vitest'
import stories from '../../public/data/stories.json'
import roster from '../../public/data/opponents.json'
import { LastStory } from '../../src/app/last-story'
import { validateRaceData } from '../../src/race/data'
import { Race } from '../../src/race/race'

function memory() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}
const blocked = () => { throw new Error('blocked') }

const data = validateRaceData(stories, roster)

function play(last: LastStory, seed: number, from = data) {
  const { id } = new Race(from, 'casual', seed, 0, last.get()).story
  last.set(id)
  return id
}

describe('passage selection', () => {
  it('never repeats a passage back to back, including after reloads', () => {
    const store = memory()
    let last = new LastStory(() => store)
    let previous = ''
    for (let seed = 0; seed < 2000; seed++) {
      if (seed % 3 === 0) last = new LastStory(() => store) // a reload
      const id = play(last, seed)
      expect(id).not.toBe(previous)
      previous = id
    }
  })

  it('picks evenly from the others after every passage', () => {
    for (const { id: previous } of stories) {
      const counts = new Map<string, number>()
      for (let seed = 0; seed < 1000 * (stories.length - 1); seed++) {
        const { id } = new Race(data, 'casual', seed, 0, previous).story
        counts.set(id, (counts.get(id) ?? 0) + 1)
      }
      expect([...counts.keys()].sort()).toEqual(stories.map(story => story.id).filter(id => id !== previous).sort())
      for (const count of counts.values()) expect(Math.abs(count - 1000)).toBeLessThan(150)
    }
  })

  it.each([
    ['blocked', blocked],
    ['full', () => ({ getItem: () => null, setItem: blocked })],
  ])('remembers for the session when storage is %s', (_, store) => {
    const last = new LastStory(store)
    expect(last.get()).toBeUndefined()
    let previous = ''
    for (let seed = 0; seed < 300; seed++) {
      const id = play(last, seed)
      expect(id).not.toBe(previous)
      previous = id
    }
  })

  it('allows a repeat when only one passage is enabled', () => {
    const single = validateRaceData(stories.map((story, index) => ({ ...story, enabled: index === 2 })), roster)
    const last = new LastStory(memory)
    expect([1, 2, 3].map(seed => play(last, seed, single))).toEqual(Array(3).fill(stories[2].id))
  })

  it('draws from every enabled passage when the remembered one no longer exists', () => {
    const seen = new Set(Array.from({ length: 300 }, (_, seed) => new Race(data, 'casual', seed, 0, 'back-door').story.id))
    expect(seen.size).toBe(stories.length)
  })
})
