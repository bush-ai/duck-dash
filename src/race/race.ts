import { scheduleCpu } from './cpu'
import type { CpuSchedule } from './cpu'
import { PLAYER_ID } from './data'
import type { Difficulty, RaceData, Story } from './data'
import { randomStream, shuffle } from './random'

const COUNTDOWN_MS = 3000

export type RaceInput = { kind: 'character'; value: string } | { kind: 'backspace' }
export type RacePhase = 'countdown' | 'racing' | 'paused' | 'finishing' | 'results' | 'abandoned'

interface RacerSnapshot {
  readonly id: string
  readonly name: string
  readonly lane: number
  readonly progress: number
  readonly speedWpm: number
  readonly finishMs: number | null
  readonly averageWpm: number | null
  readonly place: number
}

export interface RaceSnapshot {
  readonly phase: RacePhase
  readonly seed: number
  readonly difficulty: Difficulty
  readonly story: Story
  readonly activeMs: number
  readonly countdownMs: number
  readonly accepted: number
  readonly attempts: number
  readonly firstTryMatches: number
  readonly error: string | null
  readonly streak: number
  readonly accuracy: number | null
  readonly wpm: number
  readonly racers: readonly RacerSnapshot[]
}

interface Cpu {
  readonly id: string
  readonly name: string
  readonly lane: number
  readonly schedule: CpuSchedule
}

export class Race {
  readonly story: Story
  readonly seed: number
  readonly difficulty: Difficulty
  private readonly cpus: readonly Cpu[]
  private readonly priority: ReadonlyMap<string, number>
  private goMs: number
  private lastEventMs: number
  private pausedAt: number | null = null
  private finishUs: number | null = null
  private completed = false
  private abandonedAt: number | null = null
  private accepted = 0
  private attempts = 0
  private firstTryMatches = 0
  private failedIndex = false
  private error: string | null = null
  private streak = 0

  constructor(
    data: RaceData, difficulty: Difficulty, seed: number, startMs: number, previousStoryId?: string,
  ) {
    if (!Number.isFinite(startMs)) throw new RangeError('Start time must be finite')
    this.seed = seed >>> 0
    this.difficulty = difficulty
    const enabled = data.stories.filter(story => story.enabled)
    const fresh = enabled.filter(story => story.id !== previousStoryId)
    const stories = fresh.length === 0 ? enabled : fresh
    const storyIndex = Math.floor(randomStream(this.seed, 'story')() * stories.length)
    this.story = stories[storyIndex]
    const eligible = data.opponents.filter(opponent => opponent.enabled && opponent.difficulty === difficulty)
    // Four rivals, in a fresh lane order. A roster with more than four enabled draws four of them.
    const roster = shuffle(eligible, randomStream(this.seed, 'roster')).slice(0, 4)
    const tieOrder = shuffle([PLAYER_ID, ...roster.map(opponent => opponent.id)], randomStream(this.seed, 'tie'))
    this.priority = new Map(tieOrder.map((id, index) => [id, index]))
    this.cpus = roster.map((opponent, index) => ({
      id: opponent.id,
      name: opponent.name,
      lane: index + 1,
      schedule: scheduleCpu(
        opponent, this.story.text.length, randomStream(this.seed, 'cpu:' + opponent.id),
      ),
    }))
    this.lastEventMs = startMs
    this.goMs = startMs + COUNTDOWN_MS
  }

  // UI samples are read-only. Only ordered input and lifecycle events commit time.
  private eventTime(nowMs: number): number {
    if (!Number.isFinite(nowMs)) throw new RangeError('Event time must be finite')
    this.lastEventMs = Math.max(this.lastEventMs, nowMs)
    return this.lastEventMs
  }

  pause(nowMs: number): void {
    const at = this.eventTime(nowMs)
    if (this.pausedAt === null && this.finishUs === null && this.abandonedAt === null) this.pausedAt = at
  }

  resume(nowMs: number): void {
    const at = this.eventTime(nowMs)
    if (this.pausedAt === null || this.abandonedAt !== null) return
    this.goMs += at - this.pausedAt
    this.pausedAt = null
  }

  abandon(nowMs: number): void {
    const at = this.eventTime(nowMs)
    if (this.finishUs === null && this.abandonedAt === null) this.abandonedAt = this.pausedAt ?? at
  }

  input(input: RaceInput, nowMs: number): boolean {
    const at = this.eventTime(nowMs)
    if (at < this.goMs || this.pausedAt !== null || this.finishUs !== null || this.abandonedAt !== null) return false
    if (input.kind === 'backspace') {
      if (this.error === null) return false
      this.error = null
      return true
    }
    if (input.value.length !== 1 || !/^[\x20-\x7e]$/.test(input.value)) return false

    this.attempts++
    if (input.value !== this.story.text[this.accepted]) {
      this.error = input.value
      this.failedIndex = true
      this.streak = 0
      return true
    }
    if (!this.failedIndex) this.firstTryMatches++
    this.failedIndex = false
    this.error = null
    this.accepted++
    this.streak++
    if (this.accepted === this.story.text.length) this.finishUs = Math.round((at - this.goMs) * 1000)
    return true
  }

  completeStandings(): void {
    if (this.finishUs !== null) this.completed = true
  }

  snapshot(nowMs: number): RaceSnapshot {
    if (!Number.isFinite(nowMs)) throw new RangeError('Sample time must be finite')
    const at = this.abandonedAt ?? this.pausedAt ?? Math.max(this.lastEventMs, nowMs)
    const activeUs = this.finishUs ?? Math.max(0, Math.round((at - this.goMs) * 1000))
    const activeMs = activeUs / 1000
    const length = this.story.text.length
    const wpm = activeMs > 0 ? 12_000 * this.accepted / activeMs : 0
    const phase: RacePhase = this.abandonedAt !== null ? 'abandoned'
      : this.completed ? 'results'
      : this.finishUs !== null ? 'finishing'
      : this.pausedAt !== null ? 'paused'
      : at < this.goMs ? 'countdown' : 'racing'
    const player = {
      id: PLAYER_ID, name: 'Jerry', lane: 0, progress: this.accepted / length,
      speedWpm: this.finishUs === null ? wpm : 0,
      finishMs: this.finishUs === null ? null : this.finishUs / 1000,
      averageWpm: this.finishUs === null ? null : wpm,
    }
    const standings = [player, ...this.cpus.map(({ id, name, lane, schedule }) => {
      const finished = this.completed || schedule.finishUs <= activeUs
      const sample = finished ? { progress: 1, wpm: 0 } : schedule.at(activeUs / 1_000_000)
      return {
        id, name, lane, progress: sample.progress, speedWpm: sample.wpm,
        finishMs: finished ? schedule.finishUs / 1000 : null,
        averageWpm: finished ? length * 12_000_000 / schedule.finishUs : null,
      }
    })]
    standings.sort((a, b) => {
      const priority = this.priority.get(a.id)! - this.priority.get(b.id)!
      if (a.finishMs !== null && b.finishMs !== null) return a.finishMs - b.finishMs || priority
      if (a.finishMs !== null) return -1
      if (b.finishMs !== null) return 1
      return b.progress - a.progress || priority
    })
    return {
      phase, seed: this.seed, difficulty: this.difficulty, story: this.story,
      activeMs, countdownMs: Math.max(0, this.goMs - at),
      accepted: this.accepted, attempts: this.attempts, firstTryMatches: this.firstTryMatches,
      error: this.error, streak: this.streak, accuracy: this.attempts ? 100 * this.accepted / this.attempts : null,
      wpm, racers: standings.map((racer, index) => ({ ...racer, place: index + 1 })),
    }
  }
}
