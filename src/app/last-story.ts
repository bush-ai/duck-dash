const STORAGE_KEY = 'duck-dash:last-story:v1'

type Store = Pick<Storage, 'getItem' | 'setItem'>

// Remembers the last passage across reloads, or for this session when storage is unavailable.
export class LastStory {
  private session: string | undefined

  constructor(private readonly store: () => Store) {}

  get(): string | undefined {
    if (this.session !== undefined) return this.session
    try { return this.store().getItem(STORAGE_KEY) ?? undefined } catch { return undefined }
  }

  set(id: string): void {
    this.session = id
    try { this.store().setItem(STORAGE_KEY, id) } catch { /* The session copy still applies. */ }
  }
}

export const lastStory = new LastStory(() => window.localStorage)
