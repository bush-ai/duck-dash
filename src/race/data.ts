export const difficulties = ['casual', 'challengers', 'cdl'] as const
export type Difficulty = typeof difficulties[number]

export interface Story {
  readonly id: string
  readonly title: string
  readonly enabled: boolean
  readonly text: string
}

const fluctuationKeys = [
  'multiplierMin', 'multiplierMax', 'intervalMinSeconds', 'intervalMaxSeconds', 'transitionSeconds',
] as const

export type Fluctuation = Readonly<Record<typeof fluctuationKeys[number], number>>

export interface Opponent {
  readonly id: string
  readonly name: string
  readonly difficulty: Difficulty
  readonly enabled: boolean
  readonly wpmMin: number
  readonly wpmMax: number
  readonly fluctuation: Fluctuation
}

export interface RaceData {
  readonly stories: readonly Story[]
  readonly opponents: readonly Opponent[]
  readonly warnings: readonly string[]
}

type Fields = Record<string, unknown>

function fail(path: string, remedy: string): never {
  throw new Error(path + ': ' + remedy)
}

function fields(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'expected a JSON object')
  }
  return value as Fields
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'expected a JSON array')
  return value
}

function label(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'enter a nonblank string')
  return value.trim()
}

function positive(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fail(path, 'enter a finite positive number')
  }
  return value
}

function enabled(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'set enabled to true or false')
  return value
}

function unique(seen: Set<string>, value: string, path: string) {
  if (seen.has(value)) fail(path, 'choose a unique value instead of "' + value + '"')
  seen.add(value)
}

function readStories(input: unknown, warnings: string[]): readonly Story[] {
  const ids = new Set<string>()
  const stories = array(input, 'stories.json').map((value, index) => {
    const path = 'stories.json[' + index + ']'
    const row = fields(value, path)
    const id = label(row.id, path + '.id')
    unique(ids, id, path + '.id')
    const textPath = path + '.text'
    if (typeof row.text !== 'string' || !row.text.length) fail(textPath, 'enter a passage')
    const text = row.text.replace(/\r\n?/g, '\n')
    const unsupported = /[^\x20-\x7e]/u.exec(text)
    if (unsupported) {
      const code = unsupported[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')
      fail(textPath, 'replace U+' + code + ' at offset ' + unsupported.index + ' with printable ASCII')
    }
    if (text.trim() !== text) fail(textPath, 'remove leading and trailing spaces')
    const wordCount = text.split(/ +/).length
    if (wordCount < 35 || wordCount > 75) warnings.push(textPath + ': aim for 35–75 words')
    return Object.freeze({
      id, text, title: label(row.title, path + '.title'), enabled: enabled(row.enabled, path + '.enabled'),
    })
  })
  if (!stories.some(story => story.enabled)) fail('stories.json', 'enable at least one story')
  return Object.freeze(stories)
}

function readFluctuation(value: unknown, path: string, defaults?: Fluctuation): Fluctuation {
  const row = fields(value, path)
  for (const key of Object.keys(row)) {
    if (!fluctuationKeys.some(allowed => allowed === key)) fail(path + '.' + key, 'unknown fluctuation setting')
  }
  const result = {} as Record<typeof fluctuationKeys[number], number>
  for (const key of fluctuationKeys) {
    result[key] = positive(Object.hasOwn(row, key) ? row[key] : defaults?.[key], path + '.' + key)
  }
  if (result.multiplierMin > result.multiplierMax) fail(path, 'multiplierMin must be ≤ multiplierMax')
  if (result.intervalMinSeconds > result.intervalMaxSeconds) fail(path, 'intervalMinSeconds must be ≤ intervalMaxSeconds')
  if (result.transitionSeconds > result.intervalMinSeconds) fail(path, 'transitionSeconds must be ≤ intervalMinSeconds')
  return Object.freeze(result)
}

export const PLAYER_ID = 'player'
export const MAX_CPU_SEGMENTS = 10_000

function checkSchedule(
  opponent: Opponent,
  storyLengths: { shortest: number; longest: number },
  path: string,
) {
  const { wpmMin, wpmMax, fluctuation: f } = opponent
  const min = wpmMin * f.multiplierMin / 12
  const max = wpmMax * f.multiplierMax / 12
  const duration = storyLengths.longest / min
  if (
    !Number.isFinite(max) || !Number.isSafeInteger(Math.ceil(duration * 1_000_000))
    || min <= 0 || storyLengths.shortest / max < 0.000001
    || !Number.isFinite(max * f.intervalMaxSeconds)
    || f.transitionSeconds < Number.EPSILON * duration
  ) {
    fail(path, 'use speed and timing values that produce representable race times')
  }
  if (2 * Math.ceil(duration / f.intervalMinSeconds) > MAX_CPU_SEGMENTS) {
    fail(path, 'raise the minimum speed or interval to keep the schedule within 10,000 segments')
  }
}

export function validateRaceData(storyInput: unknown, opponentInput: unknown): RaceData {
  const warnings: string[] = []
  const stories = readStories(storyInput, warnings)
  const storyLengths = stories.reduce((bounds, story) => ({
    shortest: Math.min(bounds.shortest, story.text.length),
    longest: Math.max(bounds.longest, story.text.length),
  }), { shortest: Infinity, longest: 0 })
  const file = 'opponents.json'
  const root = fields(opponentInput, file)
  if (root.difficultyMultipliers !== undefined) {
    fail(file + '.difficultyMultipliers', 'remove this setting. Each rival now races at its own wpmMin and wpmMax')
  }
  const defaults = readFluctuation(root.defaultFluctuation, file + '.defaultFluctuation')
  const ids = new Set<string>()
  const names = new Set<string>()
  const opponents = array(root.opponents, file + '.opponents').map((value, index) => {
    const path = file + '.opponents[' + index + ']'
    const row = fields(value, path)
    const id = label(row.id, path + '.id')
    const name = label(row.name, path + '.name')
    if (id === PLAYER_ID) fail(path + '.id', 'player is reserved')
    if (['jerry', 'jersey jerry'].includes(name.toLowerCase())) fail(path + '.name', 'Jerry is reserved for the player')
    unique(ids, id, path + '.id')
    unique(names, name.toLowerCase(), path + '.name')
    const difficulty = difficulties.find(value => value === row.difficulty)
      ?? fail(path + '.difficulty', 'use ' + difficulties.join(', '))
    const wpmMin = positive(row.wpmMin, path + '.wpmMin')
    const wpmMax = positive(row.wpmMax, path + '.wpmMax')
    if (wpmMin > wpmMax) fail(path + '.wpmMax', 'must be ≥ wpmMin')
    const fluctuation = row.fluctuation === undefined
      ? defaults : readFluctuation(row.fluctuation, path + '.fluctuation', defaults)
    const opponent = Object.freeze({
      id, name, difficulty, wpmMin, wpmMax, fluctuation, enabled: enabled(row.enabled, path + '.enabled'),
    })
    checkSchedule(opponent, storyLengths, path)
    return opponent
  })
  for (const difficulty of difficulties) {
    if (opponents.filter(opponent => opponent.enabled && opponent.difficulty === difficulty).length < 4) {
      fail(file, 'enable at least four ' + difficulty + ' opponents')
    }
  }
  return Object.freeze({
    stories,
    opponents: Object.freeze(opponents),
    warnings: Object.freeze(warnings),
  })
}
