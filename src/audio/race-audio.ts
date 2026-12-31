import type { SoundSettings } from './sound-settings'

type State = 'stopped' | 'playing' | 'paused'

const BEEP_SECONDS = 0.13
const BEEP_LEVEL = 0.16
// The track opens loud, so it eases in from silence.
const FADE_SECONDS = 3

interface Options {
  /** Downloads and decodes the song. */
  loadSong: () => Promise<AudioBuffer>
  createContext: () => AudioContext
  /** Milliseconds, on the same clock as the race. */
  now: () => number
}

/**
 * The song and countdown beeps for one race at a time. Everything here is optional to the race:
 * failures leave it silent and never throw.
 */
export class RaceAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private song: Promise<AudioBuffer | null> | null = null
  private settings: SoundSettings
  private state: State = 'stopped'
  // Goes up whenever playback changes, so slow loading can tell that it is out of date.
  private turn = 0
  private beeps: OscillatorNode[] = []
  private music: { source: AudioBufferSourceNode; startsAt: number } | null = null
  private songPosition = 0

  constructor(private readonly options: Options, settings: SoundSettings) {
    this.settings = settings
  }

  /** Gets the song ready ahead of time, so it can start exactly at GO. */
  preload(): Promise<AudioBuffer | null> {
    return this.song ??= this.options.loadSong().catch(() => {
      this.song = null // Try again at the next race.
      return null
    })
  }

  setSound(settings: SoundSettings): void {
    this.settings = settings
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.level(), this.context.currentTime, 0.01)
    }
  }

  /** Call from the button press itself, which is what lets the browser play sound. */
  start(countdownMs: number): void {
    this.stop()
    this.songPosition = 0
    // The first beep is due at the press, so forgive the moment it takes audio to wake up.
    this.play(countdownMs, 0.4)
  }

  pause(): void {
    if (this.state !== 'playing') return
    if (this.music && this.context) {
      this.songPosition += Math.max(0, this.context.currentTime - this.music.startsAt)
    }
    this.silence()
    this.state = 'paused'
  }

  resume(countdownMs: number): void {
    if (this.state === 'paused') this.play(countdownMs, 0)
  }

  stop(): void {
    this.silence()
    this.state = 'stopped'
  }

  private level() {
    return this.settings.muted ? 0 : this.settings.volume
  }

  private silence() {
    this.turn++
    for (const node of [...this.beeps, this.music?.source]) {
      try { node?.stop() } catch { /* It never started. */ }
      node?.disconnect()
    }
    this.beeps = []
    this.music = null
  }

  private play(countdownMs: number, lateness: number) {
    this.state = 'playing'
    const goAt = this.options.now() + countdownMs
    try {
      if (!this.context) {
        const context = this.options.createContext()
        this.master = context.createGain()
        this.master.gain.value = this.level()
        this.master.connect(context.destination)
        this.context = context
      }
      const waking = this.context.resume()
      void this.schedule(this.context, this.master!, waking, countdownMs, goAt, lateness, this.turn).catch(() => {})
    } catch { /* No audio here. The race goes on without it. */ }
  }

  private async schedule(
    context: AudioContext, master: GainNode, waking: Promise<void>, countdownMs: number, goAt: number,
    lateness: number, turn: number,
  ) {
    const loading = this.preload()
    await waking
    if (turn !== this.turn) return
    const go = context.currentTime + (goAt - this.options.now()) / 1000
    // After GO there is nothing left to count down, including when a paused race resumes.
    const counts = countdownMs > 0 ? [3, 2, 1, 0] : []
    for (const beforeGo of counts) this.beep(context, master, go - beforeGo, beforeGo === 0 ? 880 : 660, lateness)

    const buffer = await loading
    if (!buffer || turn !== this.turn || this.songPosition >= buffer.duration) return
    const source = context.createBufferSource()
    source.buffer = buffer
    const startsAt = Math.max(context.currentTime, go)
    // Separate from the player's volume, so the slider and mute work normally during the fade.
    // It follows the song's position, so a pause partway through carries on from the same level.
    const fade = context.createGain()
    const faded = Math.min(1, this.songPosition / FADE_SECONDS)
    fade.gain.value = faded
    fade.gain.setValueAtTime(faded, startsAt)
    if (faded < 1) fade.gain.linearRampToValueAtTime(1, startsAt + FADE_SECONDS - this.songPosition)
    source.connect(fade).connect(master)
    source.start(startsAt, this.songPosition)
    this.music = { source, startsAt }
  }

  private beep(context: AudioContext, master: GainNode, at: number, pitch: number, lateness: number) {
    if (at < context.currentTime - lateness) return
    const start = Math.max(at, context.currentTime)
    const tone = context.createOscillator()
    const envelope = context.createGain()
    tone.frequency.value = pitch
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(BEEP_LEVEL, start + 0.01)
    envelope.gain.linearRampToValueAtTime(0, start + BEEP_SECONDS)
    tone.connect(envelope).connect(master)
    tone.start(start)
    tone.stop(start + BEEP_SECONDS)
    this.beeps.push(tone)
  }
}
