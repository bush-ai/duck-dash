import { describe, expect, test } from 'vitest'
import stories from '../../public/data/stories.json'
import roster from '../../public/data/opponents.json'
import { scheduleCpu } from '../../src/race/cpu'
import { validateRaceData } from '../../src/race/data'
import { difficulties } from '../../src/race/data'
import type { Difficulty } from '../../src/race/data'
import { Race } from '../../src/race/race'
import type { RaceSnapshot } from '../../src/race/race'
import { randomStream } from '../../src/race/random'

const constant = {
  multiplierMin: 1, multiplierMax: 1, intervalMinSeconds: 4, intervalMaxSeconds: 4, transitionSeconds: 1,
}

function fixture(text = 'ab', speeds = [24, 30, 48, 60]) {
  return validateRaceData([{ id: 'test', title: 'Test', text, enabled: true }], {
    defaultFluctuation: constant,
    opponents: difficulties.flatMap(difficulty => speeds.map((speed, index) => ({
      id: difficulty + index, name: difficulty + ' ' + index, difficulty, enabled: true, wpmMin: speed, wpmMax: speed,
    }))),
  })
}

const type = (race: Race, value: string, time: number) => race.input({ kind: 'character', value }, time)
const player = (race: RaceSnapshot) => race.racers.find(racer => racer.id === 'player')!

describe('typing and race clock', () => {
  test('uses the scheduled GO on input, including a skipped frame', () => {
    const race = new Race(fixture('A b!'), 'challengers', 12, 1000)
    expect(race.snapshot(3999).countdownMs).toBe(1)
    expect(type(race, 'A', 3999)).toBe(false)
    expect(type(race, 'A', 4000)).toBe(true)
    expect(type(race, ' ', 4300)).toBe(true)
    expect(race.snapshot(5000)).toMatchObject({ phase: 'racing', accepted: 2, wpm: 24, accuracy: 100 })
    expect(type(race, 'b', 5400)).toBe(true)
    expect(type(race, '!', 5600)).toBe(true)
    expect(player(race.snapshot(6000)).finishMs).toBe(1600)
  })

  test('retains the cursor on mistakes and accepts the correct retry directly', () => {
    const race = new Race(fixture(), 'challengers', 4, 0)
    expect(race.snapshot(3000).accuracy).toBeNull()
    type(race, 'a', 3100)
    type(race, 'x', 3200)
    type(race, 'x', 3300)
    expect(race.snapshot(3300)).toMatchObject({ accepted: 1, attempts: 3, error: 'x', streak: 0 })
    expect(type(race, 'paste', 3350)).toBe(false)
    expect(type(race, 'é', 3350)).toBe(false)
    expect(type(race, '\n', 3350)).toBe(false)
    type(race, 'b', 3500)
    expect(race.snapshot(5000)).toMatchObject({
      phase: 'finishing', accepted: 2, attempts: 4, firstTryMatches: 1, accuracy: 50, wpm: 48, error: null,
    })
  })

  test('freezes paused countdown and racing, including overlapping pause events', () => {
    const race = new Race(fixture(), 'challengers', 4, 0)
    race.pause(1000)
    race.pause(2000)
    expect(race.snapshot(10000)).toMatchObject({ phase: 'paused', countdownMs: 2000, activeMs: 0 })
    race.resume(11000)
    type(race, 'a', 13000)
    race.pause(13250)
    const paused = race.snapshot(14000)
    expect(paused.activeMs).toBe(250)
    expect(type(race, 'b', 15000)).toBe(false)
    expect(race.snapshot(20000)).toEqual(paused)
    race.resume(22000)
    type(race, 'b', 22250)
    expect(player(race.snapshot(90000)).finishMs).toBe(500)
  })

  test('handles an indefinitely slow player, abandoning and clean restart', () => {
    const data = fixture()
    const race = new Race(data, 'casual', 4, 0)
    race.completeStandings()
    expect(race.snapshot(90_000).phase).toBe('racing')
    expect(player(race.snapshot(90_000)).place).toBe(5)
    type(race, 'x', 91_000)
    race.abandon(92_000)
    expect(type(race, 'a', 93_000)).toBe(false)
    expect(race.snapshot(100_000)).toMatchObject({ phase: 'abandoned', activeMs: 89000, error: 'x' })
    const replay = new Race(data, 'casual', 5, 100_000, race.story.id)
    expect(replay.snapshot(100_000)).toMatchObject({
      phase: 'countdown', accepted: 0, activeMs: 0, attempts: 0, streak: 0, error: null, story: race.story,
    })
  })
})

describe('CPU speed and order', () => {
  test('integrates fixed speed and linear ramps', () => {
    const speed = fixture().opponents[3]
    const cpu = scheduleCpu(speed, 240, () => 0)
    expect(cpu.finishUs).toBe(48_000_000)
    expect(cpu.at(24)).toEqual({ progress: 0.5, wpm: 60 })
    const ramp = scheduleCpu({
      ...speed, fluctuation: { ...constant, multiplierMax: 2, transitionSeconds: 2 },
    }, 10, () => 0.5)
    expect(ramp.at(1)).toEqual({ progress: 0.5625, wpm: 75 })
    expect(ramp.finishUs).toBe(1_656_854)
    expect(ramp.at(2)).toEqual({ progress: 1, wpm: 0 })
  })

  test.each([[350, 1], [450, 2], [650, 3], [900, 4], [1200, 5]])(
    'places a player finishing at %i ms in position %i',
    (elapsed, expected) => {
      const race = new Race(fixture(), 'challengers', 9, 0)
      type(race, 'a', 3100)
      type(race, 'b', 3000 + elapsed)
      const finishing = race.snapshot(6000)
      expect(finishing.phase).toBe('finishing')
      expect(player(finishing).place).toBe(expected)
      expect(finishing.racers.filter(racer => racer.finishMs === null)).toHaveLength(5 - expected)
      race.completeStandings()
      const result = race.snapshot(6000)
      expect(result.phase).toBe('results')
      expect(player(result).place).toBe(expected)
      expect(result.racers.map(racer => racer.finishMs)).toEqual([400, 500, 800, 1000, elapsed].sort((a, b) => a - b))
      expect(type(race, 'c', 100_000)).toBe(false)
      expect(race.snapshot(100_000)).toEqual(result)
    },
  )

  test('breaks same-microsecond ties reproducibly', () => {
    const data = fixture('ab', [60, 60, 60, 60])
    const race = new Race(data, 'challengers', 123, 0)
    const order = race.snapshot(0).racers.map(racer => racer.id)
    expect(new Set(order).size).toBe(5)
    type(race, 'a', 3100)
    type(race, 'b', 3400)
    race.completeStandings()
    expect(race.snapshot(3400).racers.map(racer => racer.id)).toEqual(order)
    expect(race.snapshot(3400).racers.every(racer => racer.finishMs === 400)).toBe(true)
  })

  test.each([30, 60, 144, 0])('samples independently of display rate %i Hz', refreshRate => {
    const data = validateRaceData(stories, roster)
    function replay(step: number) {
      const race = new Race(data, 'challengers', 4200, 0)
      let time = 3000
      for (const value of race.story.text) {
        for (let frame = time; frame < time + 175; frame += step) race.snapshot(frame)
        time += 175
        type(race, value, time)
      }
      race.completeStandings()
      return race.snapshot(time)
    }
    expect(replay(refreshRate ? 1000 / refreshRate : 1777)).toEqual(replay(2000))
  })

  test('keeps varied speeds inside bounds across many intervals and seeds', () => {
    const data = validateRaceData(stories, roster)
    const opponent = data.opponents[0]
    const { multiplierMin, multiplierMax } = opponent.fluctuation
    for (let seed = 0; seed < 20; seed++) {
      const cpu = scheduleCpu(opponent, 500, randomStream(seed, 'bounds'))
      const min = cpu.baseWpm * multiplierMin
      const max = cpu.baseWpm * multiplierMax
      const average = 500 * 12_000_000 / cpu.finishUs
      expect(average).toBeGreaterThanOrEqual(min - 1e-6)
      expect(average).toBeLessThanOrEqual(max + 1e-6)
      for (let time = 0; time * 1_000_000 < cpu.finishUs; time += 0.7) {
        expect(cpu.at(time).wpm).toBeGreaterThanOrEqual(min - 1e-6)
        expect(cpu.at(time).wpm).toBeLessThanOrEqual(max + 1e-6)
      }
    }
  })
})

test('seeded selection is reproducible, varies, excludes disabled rows and avoids immediate repeats', () => {
  const data = validateRaceData(
    stories.map((story, index) => ({ ...story, enabled: index !== 0 })),
    { ...roster, opponents: [
      { ...roster.opponents[0], id: 'spare', name: 'Spare' },
      ...roster.opponents.map((opponent, index) => ({ ...opponent, enabled: index !== 0 })),
    ] },
  )
  const seen = new Set<string>()
  for (let seed = 0; seed < 40; seed++) {
    const first = new Race(data, 'casual', seed, 0)
    const racers = first.snapshot(0).racers
    expect(racers).toHaveLength(5)
    expect(new Set(racers.map(racer => racer.id)).size).toBe(5)
    expect(racers.some(racer => racer.id === 'jace')).toBe(false)
    expect(first.story.id).not.toBe('dd-back-door')
    expect(first.snapshot(0)).toEqual(new Race(data, 'casual', seed, 0).snapshot(0))
    expect(new Race(data, 'casual', seed, 0, first.story.id).story.id).not.toBe(first.story.id)
    seen.add(first.story.id)
  }
  expect(seen.size).toBe(stories.length - 1)
})

test('difficulty selects rivals without changing the player, the story or the typing result', () => {
  const data = validateRaceData(stories, roster)
  const raceAt = (difficulty: Difficulty) => {
    const race = new Race(data, difficulty, 11, 0)
    type(race, race.story.text[0], 3100)
    return race.snapshot(3200)
  }
  const [casual, , cdl] = difficulties.map(raceAt)
  expect(player(cdl).progress).toBe(player(casual).progress)
  expect(cdl.wpm).toBe(casual.wpm)
  expect(cdl.story).toEqual(casual.story)
})

describe('supplied rosters', () => {
  const data = validateRaceData(stories, roster)
  const rosters = {
    casual: ['Jace', 'Mook', 'Numbers', 'Swaggy'],
    challengers: ['Capsidal', 'Johnny', 'Wrecks', 'cWadz'],
    cdl: ['Dashy', 'Hydra', 'Mercules', 'Simp'],
  }

  test.each(difficulties)('races Jerry against all four %s rivals at their configured speeds', difficulty => {
    for (let seed = 0; seed < 30; seed++) {
      const racers = new Race(data, difficulty, seed, 0).snapshot(0).racers
      expect(racers.map(racer => racer.name).sort()).toEqual(['Jerry', ...rosters[difficulty]].sort())
    }
    const speeds = new Set<number>()
    for (const opponent of data.opponents.filter(row => row.difficulty === difficulty)) {
      for (let seed = 0; seed < 30; seed++) {
        const { baseWpm } = scheduleCpu(opponent, 240, randomStream(seed, 'cpu:' + opponent.id))
        expect(baseWpm).toBeGreaterThanOrEqual(opponent.wpmMin)
        expect(baseWpm).toBeLessThanOrEqual(opponent.wpmMax)
        speeds.add(baseWpm)
      }
    }
    expect(speeds.size).toBe(120)
  })

  test('rivals ignore how the player types', () => {
    const run = (typed: number) => {
      const race = new Race(data, 'cdl', 77, 0)
      for (let i = 0; i < typed; i++) type(race, race.story.text[i], 3000 + i * 20)
      return race.snapshot(20_000).racers.filter(racer => racer.id !== 'player').map(({ id, progress }) => ({ id, progress }))
    }
    expect(run(200)).toEqual(run(0))
  })

  // Balance targets, as a range of win rates. Run `npm run balance` for the full picture.
  test.each([
    ['casual', 40, 0.6, 0.97],
    ['challengers', 67, 0.6, 0.92], ['challengers', 70, 0.8, 0.99],
    ['cdl', 67, 0.005, 0.15], ['cdl', 70, 0.02, 0.25], ['cdl', 80, 0.5, 0.95],
  ] as const)('%s at %i WPM wins as often as intended', (difficulty, wpm, least, most) => {
    const places = [0, 0, 0, 0, 0]
    for (let seed = 0; seed < 1000; seed++) {
      const race = new Race(data, difficulty, seed, 0)
      ;[...race.story.text].forEach((value, index) => type(race, value, 3000 + 12_000 * (index + 1) / wpm))
      places[player(race.snapshot(1e9)).place - 1]++
    }
    expect(places[0] / 1000).toBeGreaterThan(least)
    expect(places[0] / 1000).toBeLessThan(most)
    if (difficulty === 'cdl' && wpm <= 70) {
      // Usually 2nd to 4th, with last place still possible.
      expect((places[1] + places[2] + places[3]) / 1000).toBeGreaterThan(0.7)
      expect(places[4]).toBeGreaterThan(0)
    }
  })
})
