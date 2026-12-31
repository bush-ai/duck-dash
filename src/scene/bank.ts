import { randomStream } from '../race/random'

// x, y, z, scale, turn, optional stretch along the shore
export type Placement = readonly [number, number, number, number, number, number?]
export type Planting = Readonly<Record<string, readonly Placement[]>>

// The hand-placed opening ends here. Everything after it is generated in sections.
export const OPENING_END = 23
export const SECTION_LENGTH = 24
// How far the bank runs past the finish, enough to fill the widest view.
export const PAST_FINISH = 40

// Scale ranges that keep every crown inside the race camera's frame.
const palms = {
  palm_tall: [0.42, 0.5],
  palm_medium: [0.62, 0.74],
  palm_short: [0.74, 0.96],
} as const
type Palm = keyof typeof palms

// Palm count, whether they bunch together, ferns, and extra rocks set back from the shore.
// Neighbors differ, and the random placement inside each keeps repeats from matching.
const layouts: readonly { kinds: readonly Palm[]; palms: number; bunched: boolean; ferns: number; inland: number }[] = [
  { kinds: ['palm_medium', 'palm_short'], palms: 5, bunched: true, ferns: 6, inland: 0 },
  { kinds: ['palm_short', 'palm_tall'], palms: 3, bunched: false, ferns: 7, inland: 1 },
  { kinds: ['palm_tall', 'palm_medium'], palms: 4, bunched: false, ferns: 6, inland: 0 },
  { kinds: ['palm_medium', 'palm_short'], palms: 2, bunched: true, ferns: 8, inland: 2 },
  { kinds: ['palm_short', 'palm_tall'], palms: 4, bunched: true, ferns: 6, inland: 1 },
]

/** Scenery for one stretch of bank. The same index always gives the same stretch, whatever the passage length. */
export function bankSection(index: number): Planting {
  const random = randomStream(index, 'bank')
  const between = (min: number, max: number) => min + (max - min) * random()
  const start = OPENING_END + index * SECTION_LENGTH
  const layout = layouts[index % layouts.length]
  const planting: Record<string, Placement[]> = { boulder_01: [], fern_02_b: [], fern_02_c: [] }

  // Shore rocks, close enough together to hide the bank's straight edge.
  const rocks = 6
  for (let i = 0; i < rocks; i++) {
    const x = start + (i + 0.5) * SECTION_LENGTH / rocks + between(-0.45, 0.45)
    planting.boulder_01.push([x, between(-0.5, -0.38), between(-9.7, -9.5), between(1.45, 2), between(0, 6.28), between(1.4, 1.7)])
  }
  for (let i = 0; i < layout.inland; i++) {
    planting.boulder_01.push([start + between(2, 22), -0.2, between(-13.6, -11.8), between(1.5, 2.3), between(0, 6.28), 1.2])
  }

  // Alternate ferns between the shore and the back of the bank.
  for (let i = 0; i < layout.ferns; i++) {
    const x = start + (i + between(0.15, 0.85)) * SECTION_LENGTH / layout.ferns
    const back = i % 2 === 1
    planting[random() < 0.5 ? 'fern_02_b' : 'fern_02_c']
      .push([x, 0.15, back ? between(-15.6, -12.2) : between(-11, -10.2), back ? between(3, 3.8) : between(2.5, 3), between(0, 6.28)])
  }

  const width = layout.bunched ? 13 : 23
  const palmStart = start + between(0.5, SECTION_LENGTH - width - 0.5)
  for (let i = 0; i < layout.palms; i++) {
    const kind = layout.kinds[Math.floor(random() * layout.kinds.length)]
    const [min, max] = palms[kind]
    planting[kind] = [...planting[kind] ?? [], [
      palmStart + (i + between(0.2, 0.8)) * width / layout.palms, 0.1, between(-14.4, -11.3), between(min, max), between(0, 6.28),
    ]]
  }
  return planting
}

/** Enough sections to carry the bank past the finish of a course this long. */
export function bankSections(length: number): readonly Planting[] {
  const end = length + PAST_FINISH - 2
  const count = Math.max(0, Math.ceil((end - OPENING_END) / SECTION_LENGTH))
  return Array.from({ length: count }, (_, index) => {
    const section = bankSection(index)
    return index < count - 1 ? section : Object.fromEntries(
      Object.entries(section).map(([name, placements]) => [name, placements.filter(([x]) => x <= end)]),
    )
  })
}

// Colored lamps along the shore, pink and cyan in turn. The water shader draws their reflections at the same spots.
export const lampX = (index: number) => index === 0 ? 3.4 : 12 + 16 * (index - 1)
