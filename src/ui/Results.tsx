import { PLAYER_ID } from '../race/data'
import type { BestResult } from '../app/records'
import type { RaceSnapshot } from '../race/race'

export function raceTime(ms: number | null, digits = 2) {
  if (ms === null) return '—'
  const seconds = ms / 1000
  const factor = 10 ** digits
  const ticks = Math.floor(seconds * factor + 1e-8)
  const whole = Math.floor(ticks / factor)
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
    + '.' + String(ticks % factor).padStart(digits, '0')
}

function PersonalBest({ best, finishMs }: { best: BestResult; finishMs: number }) {
  const { previousMs, isBest, saved } = best
  // Show full precision when two different times would look the same.
  const digits = previousMs !== null && previousMs !== finishMs && raceTime(previousMs) === raceTime(finishMs) ? 6 : 2
  return (
    <p className={'personal-best' + (isBest ? ' is-new' : '')} data-testid="personal-best">
      {previousMs === null ? <><strong>First finish here.</strong> This is the time to beat.</>
        : isBest ? <><strong>New personal best!</strong> Previous: {raceTime(previousMs, digits)}</>
        : <>Personal best: <strong>{raceTime(previousMs, digits)}</strong></>}
      <small>For this passage and difficulty.{!saved && ' Your browser blocked saving, so it lasts until you close the page.'}</small>
    </p>
  )
}

export function Results({
  snapshot, best, again, menu,
}: {
  snapshot: RaceSnapshot
  best: BestResult | null
  again: () => void
  menu: () => void
}) {
  const player = snapshot.racers.find(racer => racer.id === PLAYER_ID)!
  const finishing = snapshot.phase === 'finishing'
  const close = snapshot.racers.some((racer, index, list) => index > 0 && racer.finishMs != null
    && list[index - 1].finishMs != null && raceTime(racer.finishMs) === raceTime(list[index - 1].finishMs))
  const tied = snapshot.racers.some((racer, index, list) => index > 0 && racer.finishMs != null
    && racer.finishMs === list[index - 1].finishMs)
  const digits = close ? 6 : 2
  return (
    <section className="results" aria-labelledby="finish-heading">
      <p className="eyebrow">RACE RESULTS</p>
      <h1 id="finish-heading" tabIndex={-1}>#{player.place} SEED{player.place === 1 ? ' SECURED' : ''}</h1>
      <div className="result-stats">
        <div><strong>{Math.round(snapshot.wpm)}</strong><span>WPM</span></div>
        <div><strong>{Math.round(snapshot.accuracy ?? 0)}%</strong><span>ACCURACY</span></div>
        <div><strong>{raceTime(player.finishMs, digits)}</strong><span>YOUR TIME</span></div>
      </div>
      {best && <PersonalBest best={best} finishMs={player.finishMs!} />}
      {finishing ? <p role="status">Completing standings…</p> : (
        <>
          <table aria-label="Final standings">
            <thead><tr><th scope="col">#</th><th scope="col">Racer</th><th scope="col">WPM</th><th scope="col">Time</th></tr></thead>
            <tbody>
              {snapshot.racers.map(racer => (
                <tr key={racer.id} className={racer.id === PLAYER_ID ? 'you' : undefined}>
                  <td>{racer.place}</td><th scope="row">{racer.name}</th>
                  <td>{racer.averageWpm === null ? '—' : Math.round(racer.averageWpm)}</td>
                  <td>{raceTime(racer.finishMs, digits)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {tied && <p className="subtle">Exact ties use the race’s seeded lane order.</p>}
          <div className="actions"><button className="primary" onClick={again}>Race again</button>
            <button className="secondary" onClick={menu}>Main menu</button></div>
        </>
      )}
    </section>
  )
}
