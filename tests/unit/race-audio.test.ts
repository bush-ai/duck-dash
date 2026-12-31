import { beforeEach, describe, expect, it } from 'vitest'
import { RaceAudio } from '../../src/audio/race-audio'
import { defaultSound, loadSound, saveSound } from '../../src/audio/sound-settings'

interface Played { kind: 'song' | 'beep'; at: number; offset: number; pitch: number; stoppedAt: number | null }

const DURATION = 120
let clock = 0 // seconds, shared by the race and the audio
let played: Played[] = []
let level = 0
let fades: { from: number; at: number; until: number }[] = []

function fakeContext() {
  const param = () => {
    let from = { value: 0, at: 0 }
    return {
      value: 0, setTargetAtTime() {},
      setValueAtTime(value: number, at: number) { from = { value, at } },
      // Only the song's fade ramps to full level. Beeps are much quieter.
      linearRampToValueAtTime(value: number, until: number) { if (value === 1) fades.push({ from: from.value, at: from.at, until }) },
    }
  }
  const node = (kind: Played['kind']) => {
    const frequency = param()
    let entry: Played
    return {
      frequency, buffer: null, connect: (next: unknown) => next, disconnect() {},
      start(at: number, offset = 0) { entry = { kind, at, offset, pitch: frequency.value, stoppedAt: null }; played.push(entry) },
      stop(at = clock) { entry.stoppedAt = at },
    }
  }
  let gains = 0
  return {
    get currentTime() { return clock },
    destination: {},
    resume: () => Promise.resolve(),
    createOscillator: () => node('beep'),
    createBufferSource: () => node('song'),
    createGain: () => {
      const gain = gains++ === 0
        ? { get value() { return level }, set value(next) { level = next }, setTargetAtTime(next: number) { level = next } }
        : param()
      return { gain, connect: (next: unknown) => next }
    },
  } as unknown as AudioContext
}

const song = { duration: DURATION } as AudioBuffer
const settle = () => new Promise(resolve => setTimeout(resolve))
const songs = () => played.filter(({ kind }) => kind === 'song')
const beeps = () => played.filter(({ kind }) => kind === 'beep')
const make = (options: Partial<ConstructorParameters<typeof RaceAudio>[0]> = {}) => new RaceAudio({
  loadSong: () => Promise.resolve(song), createContext: fakeContext, now: () => clock * 1000, ...options,
}, defaultSound)

beforeEach(() => { clock = 10; played = []; level = 0; fades = [] })

describe('race audio', () => {
  it('beeps on 3, 2 and 1, then starts the song from the top with a higher beep at GO', async () => {
    make().start(3000)
    await settle()
    expect(beeps().map(({ at }) => at)).toEqual([10, 11, 12, 13])
    expect(beeps()[3].pitch).toBeGreaterThan(beeps()[2].pitch)
    expect(songs()).toMatchObject([{ at: 13, offset: 0, stoppedAt: null }])
  })

  it('resumes from the same spot and only then', async () => {
    const audio = make()
    audio.resume(0)
    audio.start(3000); await settle()
    clock = 20; audio.pause(); audio.pause()
    expect(songs()[0].stoppedAt).toBe(20)
    clock = 50; audio.resume(0); await settle()
    clock = 55; audio.pause()
    clock = 60; audio.resume(0); await settle()
    expect(songs()).toMatchObject([{ offset: 0 }, { at: 50, offset: 7 }, { at: 60, offset: 12 }])
    expect(beeps()).toHaveLength(4)
  })

  it('fades in over three seconds, picks up a paused fade, and starts fresh each race', async () => {
    const audio = make()
    audio.start(3000); await settle()
    clock = 14.5; audio.pause()
    clock = 20; audio.resume(0); await settle()
    clock = 30; audio.pause(); audio.resume(0); await settle()
    audio.start(3000); await settle()
    expect(fades).toEqual([
      { from: 0, at: 13, until: 16 }, { from: 0.5, at: 20, until: 21.5 }, { from: 0, at: 33, until: 36 },
    ])
  })

  it('finishes the countdown after a pause without repeating beeps', async () => {
    const audio = make()
    audio.start(3000); await settle()
    clock = 11.5; audio.pause()
    clock = 30; audio.resume(1500); await settle()
    expect(beeps().slice(4).map(({ at }) => at)).toEqual([30.5, 31.5])
    expect(songs()[1]).toMatchObject({ at: 31.5, offset: 0 })
  })

  it('never leaves two songs playing, however often the race restarts', async () => {
    const audio = make()
    for (let i = 0; i < 20; i++) { audio.start(3000); if (i % 2) await settle(); clock += 5 }
    await settle()
    expect(songs().filter(({ stoppedAt }) => stoppedAt === null)).toHaveLength(1)
    expect(songs().every(({ offset }) => offset === 0)).toBe(true)
    audio.stop()
    expect(songs().every(({ stoppedAt }) => stoppedAt !== null)).toBe(true)
    audio.resume(0); await settle()
    expect(songs().filter(({ stoppedAt }) => stoppedAt === null)).toHaveLength(0)
  })

  it('does not start a song that finishes loading after the race is over', async () => {
    let arrive = (_: AudioBuffer) => {}
    const audio = make({ loadSong: () => new Promise(resolve => { arrive = resolve }) })
    audio.start(3000); await settle()
    audio.stop(); arrive(song); await settle()
    expect(songs()).toEqual([])
  })

  it('lets the song end instead of restarting it', async () => {
    const audio = make()
    audio.start(0); await settle()
    clock += DURATION + 5; audio.pause(); audio.resume(0); await settle()
    expect(songs()).toHaveLength(1)
  })

  it('applies volume and mute at once, and unmuting restores the volume', async () => {
    const audio = make()
    audio.start(3000); await settle()
    expect(level).toBe(0.5)
    audio.setSound({ volume: 0.3, muted: false }); expect(level).toBe(0.3)
    audio.setSound({ volume: 0.3, muted: true }); expect(level).toBe(0)
    audio.setSound({ volume: 0.3, muted: false }); expect(level).toBe(0.3)
  })

  it('stays quiet without throwing when audio is missing, and retries a failed download', async () => {
    const none = make({ createContext: () => { throw new Error('no audio') } })
    none.start(3000); none.pause(); none.resume(0); none.stop()
    let tries = 0
    const flaky = make({ loadSong: () => tries++ === 0 ? Promise.reject(new Error('offline')) : Promise.resolve(song) })
    flaky.preload(); await settle()
    flaky.start(3000); await settle()
    expect(songs()).toHaveLength(1)
    expect(beeps()).toHaveLength(4)
  })
})

describe('sound settings', () => {
  const store = (raw: string | null) => {
    let value = raw
    return { getItem: () => value, setItem: (_: string, next: string) => { value = next } }
  }

  it('defaults to 50% and remembers changes', () => {
    const saved = store(null)
    expect(loadSound(() => saved)).toEqual({ volume: 0.5, muted: false })
    saveSound(() => saved, { volume: 0.25, muted: true })
    expect(loadSound(() => saved)).toEqual({ volume: 0.25, muted: true })
  })

  it('ignores damaged or blocked storage', () => {
    for (const raw of ['{', 'null', '{"volume":0}', '{"volume":9}', '{"volume":"loud"}']) expect(loadSound(() => store(raw))).toEqual(defaultSound)
    const blocked = () => { throw new Error('blocked') }
    expect(loadSound(blocked)).toEqual(defaultSound)
    expect(() => saveSound(blocked, defaultSound)).not.toThrow()
  })
})
