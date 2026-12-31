const STORAGE_KEY = 'duck-dash:sound:v1'

export interface SoundSettings {
  /** Above 0 and up to 1. Kept while muted, so unmuting can restore it. */
  readonly volume: number
  readonly muted: boolean
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export const defaultSound: SoundSettings = { volume: 0.5, muted: false }

export function loadSound(store: () => Store): SoundSettings {
  try {
    const { volume, muted } = JSON.parse(store().getItem(STORAGE_KEY) ?? '{}')
    return {
      volume: typeof volume === 'number' && volume > 0 && volume <= 1 ? volume : defaultSound.volume,
      muted: muted === true,
    }
  } catch { return defaultSound }
}

export function saveSound(store: () => Store, { volume, muted }: SoundSettings): void {
  try { store().setItem(STORAGE_KEY, JSON.stringify({ volume, muted })) } catch { /* It still applies until the page closes. */ }
}
