import { MAX_CPU_SEGMENTS } from './data'
import type { Opponent } from './data'

interface Segment {
  start: number
  duration: number
  characters: number
  speedFrom: number
  speedTo: number
}

export interface CpuSchedule {
  readonly finishUs: number
  readonly baseWpm: number
  at(elapsedSeconds: number): { progress: number; wpm: number }
}

function distance(segment: Segment, seconds: number): number {
  const fraction = seconds / segment.duration
  const midpointSpeed = segment.speedFrom + (segment.speedTo - segment.speedFrom) * (fraction / 2)
  return seconds * midpointSpeed
}

function crossing(segment: Segment, remaining: number): number {
  if (segment.speedFrom === segment.speedTo) return remaining / segment.speedFrom
  let low = 0
  let high = segment.duration
  while (high - low > 1e-9) {
    const mid = low + (high - low) / 2
    if (mid === low || mid === high) break
    if (distance(segment, mid) < remaining) low = mid
    else high = mid
  }
  return low + (high - low) / 2
}

export function scheduleCpu(
  opponent: Opponent,
  length: number,
  random: () => number,
): CpuSchedule {
  const f = opponent.fluctuation
  const sample = (min: number, max: number) => min + (max - min) * random()
  const baseWpm = sample(opponent.wpmMin, opponent.wpmMax)
  let speed = baseWpm * Math.min(f.multiplierMax, Math.max(f.multiplierMin, 1)) / 12
  let start = 0
  let characters = 0
  let finish: number | undefined
  const segments: Segment[] = []

  function append(duration: number, target: number) {
    if (duration === 0) return
    if (segments.length >= MAX_CPU_SEGMENTS) throw new Error('CPU schedule exceeds the segment limit')
    const segment = { start, duration, characters, speedFrom: speed, speedTo: target }
    const gain = distance(segment, duration)
    segments.push(segment)
    if (gain >= length - characters) finish = start + crossing(segment, length - characters)
    characters += gain
    start += duration
    speed = target
  }

  while (finish === undefined) {
    const target = baseWpm * sample(f.multiplierMin, f.multiplierMax) / 12
    const interval = sample(f.intervalMinSeconds, f.intervalMaxSeconds)
    append(f.transitionSeconds, target)
    if (finish === undefined) append(interval - f.transitionSeconds, target)
  }

  const finishUs = Math.round(finish * 1_000_000)
  return {
    baseWpm,
    finishUs,
    at(elapsedSeconds) {
      if (elapsedSeconds * 1_000_000 >= finishUs) return { progress: 1, wpm: 0 }
      const elapsed = Math.max(0, elapsedSeconds)
      let low = 0
      let high = segments.length - 1
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        if (segments[mid].start <= elapsed) low = mid
        else high = mid - 1
      }
      const segment = segments[low]
      const local = elapsed - segment.start
      return {
        progress: Math.min(1, (segment.characters + distance(segment, local)) / length),
        wpm: 12 * (segment.speedFrom + (segment.speedTo - segment.speedFrom) * (local / segment.duration)),
      }
    },
  }
}
