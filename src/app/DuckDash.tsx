import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { initialSound, raceAudio } from '../audio'
import { saveSound } from '../audio/sound-settings'
import type { SoundSettings } from '../audio/sound-settings'
import { TypingField } from '../input/TypingField'
import { difficulties, PLAYER_ID } from '../race/data'
import type { Difficulty, RaceData } from '../race/data'
import { Race } from '../race/race'
import type { RaceInput, RaceSnapshot } from '../race/race'
import { RaceViewport } from '../scene/RaceViewport'
import { Passage } from '../ui/Passage'
import { raceTime, Results } from '../ui/Results'
import { SoundControls } from '../ui/SoundControls'
import { lastStory } from './last-story'
import { loadRaceData } from './load-data'
import { records } from './records'
import type { BestResult } from './records'

const difficultyNames = { casual: 'Casual', challengers: 'Challengers', cdl: 'CDL' }

export function DuckDash() {
  const [loaded, setLoaded] = useState<RaceData | null>(null)
  const [dataError, setDataError] = useState('')
  const [request, setRequest] = useState(0)
  const [graphicsReady, setGraphicsReady] = useState(false)
  const [difficulty, setDifficulty] = useState<Difficulty>('challengers')
  const [snapshot, setSnapshot] = useState<RaceSnapshot | null>(null)
  const [best, setBest] = useState<BestResult | null>(null)
  const [displayWpm, setDisplayWpm] = useState(0)
  const [sound, setSound] = useState(initialSound)
  const soundControls = useRef<HTMLDivElement>(null)
  const usingSoundControls = useRef(false)
  const smoothedWpm = useRef({ value: 0, sampledAt: 0 })
  const activeRace = useRef<Race | null>(null)
  const finishingSince = useRef<number | null>(null)
  const inputField = useRef<HTMLInputElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const screen = snapshot?.phase === 'abandoned' ? 'ready' : snapshot?.phase ?? 'ready'
  const player = snapshot?.racers.find(racer => racer.id === PLAYER_ID)
  const results = screen === 'finishing' || screen === 'results'
  const canType = screen === 'countdown' || screen === 'racing'
  const isPaused = screen === 'paused'

  useEffect(() => {
    const controller = new AbortController()
    void loadRaceData(controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded(result)
    }).catch(error => {
      if (!controller.signal.aborted) setDataError(error instanceof Error ? error.message : String(error))
    })
    return () => controller.abort()
  }, [request])

  const pause = useCallback(() => {
    const race = activeRace.current
    if (!race) return
    const now = performance.now()
    race.pause(now)
    raceAudio.pause()
    setSnapshot(race.snapshot(now))
  }, [])

  useEffect(() => {
    void raceAudio.preload()
    return () => raceAudio.stop()
  }, [])

  // Using the sound controls with a mouse or finger borrows focus from the typing field without pausing.
  useEffect(() => {
    const down = (event: PointerEvent) => {
      usingSoundControls.current = !!soundControls.current?.contains(event.target as Node)
    }
    const release = () => { if (usingSoundControls.current) inputField.current?.focus({ preventScroll: true }) }
    const key = () => { usingSoundControls.current = false }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', release)
    window.addEventListener('click', release)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('click', release)
      window.removeEventListener('keydown', key, true)
    }
  }, [])

  function changeSound(next: SoundSettings) {
    setSound(next)
    raceAudio.setSound(next)
    saveSound(() => window.localStorage, next)
  }

  const contextLost = useCallback(() => {
    setGraphicsReady(false)
    pause()
  }, [pause])

  const contextReady = useCallback(() => setGraphicsReady(true), [])

  useEffect(() => {
    const visibilityChanged = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', visibilityChanged)
    window.addEventListener('blur', pause)
    return () => {
      document.removeEventListener('visibilitychange', visibilityChanged)
      window.removeEventListener('blur', pause)
    }
  }, [pause])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const race = activeRace.current
      if (!race) return
      const now = performance.now()
      let next = race.snapshot(now)
      if (next.phase === 'paused' || next.phase === 'results') return
      if (next.phase === 'finishing') {
        finishingSince.current ??= now
        if (now - finishingSince.current >= 650) {
          race.completeStandings()
          next = race.snapshot(now)
        }
      }
      if (next.phase === 'racing') {
        const smoothing = smoothedWpm.current
        const raw = next.activeMs < 500 ? 0 : next.wpm
        smoothing.value += (raw - smoothing.value) * (1 - Math.exp(-(now - smoothing.sampledAt) / 330))
        smoothing.sampledAt = now
        setDisplayWpm(Math.round(smoothing.value))
      }
      setSnapshot(next)
    }, 100)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (screen === 'results') document.getElementById('finish-heading')?.focus()
  }, [screen])

  function start() {
    if (!loaded || !graphicsReady) return
    const now = performance.now()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    const race = new Race(loaded, difficulty, seed, now, lastStory.get())
    lastStory.set(race.story.id)
    activeRace.current = race
    raceAudio.start(race.snapshot(now).countdownMs)
    finishingSince.current = null
    smoothedWpm.current = { value: 0, sampledAt: now }
    flushSync(() => {
      setDisplayWpm(0)
      setBest(null)
      setSnapshot(race.snapshot(now))
    })
    inputField.current?.focus({ preventScroll: true })
  }

  function resume() {
    if (!graphicsReady || !activeRace.current) return
    const now = performance.now()
    activeRace.current.resume(now)
    raceAudio.resume(activeRace.current.snapshot(now).countdownMs)
    smoothedWpm.current.sampledAt = now
    flushSync(() => setSnapshot(activeRace.current!.snapshot(now)))
    inputField.current?.focus({ preventScroll: true })
  }

  function menu() {
    activeRace.current?.abandon(performance.now())
    activeRace.current = null
    raceAudio.stop()
    finishingSince.current = null
    flushSync(() => setSnapshot(null))
    menuButton.current?.focus({ preventScroll: true })
  }

  function type(input: RaceInput, at: number) {
    const race = activeRace.current
    if (!race || !race.input(input, at)) return
    const next = race.snapshot(at)
    if (next.phase === 'finishing') {
      raceAudio.stop()
      finishingSince.current = performance.now()
      const finishMs = next.racers.find(racer => racer.id === PLAYER_ID)!.finishMs!
      setBest(records.finish(next.difficulty, next.story, finishMs))
    }
    setSnapshot(next)
  }

  const expected = snapshot?.story.text[snapshot.accepted]
  const retryKey = expected === ' ' ? 'Space' : expected ? '“' + expected + '”' : ''

  return (
    <>
      <header className="topbar">
        <a className="wordmark" href={import.meta.env.BASE_URL} aria-label="Jerry’s Duck Derby home"><span>Jerry’s</span> <em>Duck Derby</em></a>
        <SoundControls ref={soundControls} sound={sound} onChange={changeSound} />
      </header>
      <main className={'game-shell' + (results ? ' game-finished' : '')}>
        <div className="track">
          <RaceViewport race={activeRace} view={screen} onReady={contextReady} onContextLoss={contextLost}>
            {!results && snapshot && player && (
              <div className="race-hud">
                <div className="hud-time"><span>RACE TIME</span><strong>{raceTime(snapshot.activeMs)}</strong></div>
                <div className="hud-progress">
                  <span>PROGRESS <strong>{Math.floor(player.progress * 100)}%</strong></span>
                  <progress aria-label="Race progress" value={player.progress} max={1} />
                </div>
                <div className="hud-place"><span>PLACE</span><strong>{player.place}<small> / 5</small></strong></div>
              </div>
            )}
            {screen === 'countdown' && snapshot && (
              <div role="status" className="race-countdown" data-testid="countdown">
                <strong>{Math.max(1, Math.ceil(snapshot.countdownMs / 1000))}</strong>
                <span>GET READY</span>
              </div>
            )}
            {screen === 'racing' && snapshot && snapshot.activeMs < 700 &&
              <div role="status" className="race-countdown go"><strong>GO!</strong></div>}
            {isPaused && (
              <div className="pause-overlay" role="status">
                <h2>Race paused</h2>
                <div className="actions">
                  <button className="primary" disabled={!graphicsReady} onClick={resume}>Resume</button>
                  <button className="secondary" onClick={menu}>Main menu</button>
                </div>
              </div>
            )}
          </RaceViewport>
        </div>

        {screen === 'ready' && (
          <section className="race-menu">
            <div>
              <h1>Type to race</h1>
              <p>Beat four rivals to the finish. Missed a key? Just type it again.</p>
            </div>
            <div className="start-controls">
              <fieldset className="segmented difficulty">
                <legend>Difficulty</legend>
                <div className="difficulty-track">
                  {difficulties.map(value => (
                    <label key={value}>
                      <input type="radio" name="difficulty" value={value}
                        checked={value === difficulty} onChange={() => setDifficulty(value)} />
                      <span>{difficultyNames[value]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button ref={menuButton} className="primary" disabled={!graphicsReady || !loaded} onClick={start}>
                {dataError ? 'Race unavailable' : graphicsReady && loaded ? 'Start race' : 'Loading race…'}
              </button>
            </div>
            {dataError && <div className="data-error">
              <p role="alert">{dataError}</p>
              <button className="secondary" onClick={() => { setDataError(''); setRequest(value => value + 1) }}>
                Retry race data
              </button>
            </div>}
            {!!loaded?.warnings.length && <ul className="data-warnings">
              {loaded.warnings.map(warning => <li key={warning}>{warning}</li>)}
            </ul>}
          </section>
        )}

        {!results && screen !== 'ready' && snapshot && (
          <section className="typing-panel" aria-label="Typing race controls">
            <div className="typing-heading">
              <h1>{snapshot.story.title}</h1>
              <button className="quiet" onClick={pause} disabled={isPaused}>Pause <kbd>Esc</kbd></button>
            </div>
            <div className={'typing-surface' + (snapshot.error && !isPaused ? ' has-error' : '')}
              onClick={() => { if (canType) inputField.current?.focus({ preventScroll: true }) }}>
              <Passage snapshot={snapshot} />
              {canType && (
                <TypingField ref={inputField} onType={type} onPause={pause}
                  onBlur={() => { if (!usingSoundControls.current) pause() }}
                  describedBy="accessible-passage typing-feedback" />
              )}
            </div>
            <div className="typing-footer">
              <p id="typing-feedback" role="status" aria-live="polite">
                {isPaused ? 'The race clock is paused.' : snapshot.error
                  ? 'Try again. Type ' + retryKey + ' to continue.'
                  : 'Match the passage exactly, including capital letters.'}
              </p>
              <dl className="typing-stats">
                <div><dt>WPM</dt><dd>{displayWpm}</dd></div>
                <div><dt>Accuracy</dt><dd>{snapshot.accuracy === null ? '—' : Math.round(snapshot.accuracy) + '%'}</dd></div>
                <div><dt>Streak</dt><dd>{snapshot.streak}</dd></div>
              </dl>
            </div>
          </section>
        )}

        {results && snapshot && <Results snapshot={snapshot} best={best} again={start} menu={menu} />}
      </main>
    </>
  )
}
