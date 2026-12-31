import type { Difficulty, Story } from '../race/data'

const STORAGE_KEY = 'duck-dash:records:v1'

interface StoredBest {
  text: string
  ms: number
}

export interface BestResult {
  /** The best before this race, or null for a first finish. */
  readonly previousMs: number | null
  readonly isBest: boolean
  /** False when the browser refused to store it, so it lasts only until the page closes. */
  readonly saved: boolean
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

function parse(raw: string | null): Map<string, StoredBest> {
  const records = new Map<string, StoredBest>()
  if (!raw) return records
  try {
    const data: unknown = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return records
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value.text === 'string' && Number.isFinite(value.ms) && value.ms > 0) {
        records.set(key, { text: value.text, ms: value.ms })
      }
    }
  } catch { /* Unreadable records count as none. */ }
  return records
}

// One best per difficulty and story. Editing a story's text makes its old best stop counting.
export class Records {
  private readonly session = new Map<string, StoredBest>()

  constructor(private readonly store: () => Store) {}

  finish(difficulty: Difficulty, story: Story, ms: number): BestResult {
    const key = difficulty + ':' + story.id
    let stored = new Map<string, StoredBest>()
    try { stored = parse(this.store().getItem(STORAGE_KEY)) } catch { /* Storage is blocked. */ }

    // Read again each time, so a faster race in another tab is respected.
    const times = [stored.get(key), this.session.get(key)]
      .filter(best => best?.text === story.text).map(best => best!.ms)
    const previousMs = times.length ? Math.min(...times) : null
    const isBest = previousMs === null || ms < previousMs
    const best = { text: story.text, ms: isBest ? ms : previousMs }
    this.session.set(key, best)

    let saved = true
    const current = stored.get(key)
    if (current?.text !== best.text || current.ms !== best.ms) {
      try {
        stored.set(key, best)
        this.store().setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(stored)))
      } catch { saved = false }
    }
    return { previousMs, isBest, saved }
  }
}

export const records = new Records(() => window.localStorage)
