import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { loadRaceData } from './app/load-data'
import type { RaceData } from './race/data'
import { Race } from './race/race'
import type { RaceSnapshot } from './race/race'
import { GraphicsProbe } from './scene/GraphicsProbe'
import { ModelReview } from './scene/ModelReview'
import { DuckDash } from './app/DuckDash'
import './style.css'

type Content = { data: RaceData; sample: RaceSnapshot } | { error: string } | null

function FoundationCheck() {
  const [request, setRequest] = useState(0)
  const [content, setContent] = useState<Content>(null)
  useEffect(() => {
    const controller = new AbortController()
    void loadRaceData(controller.signal).then(data => {
      if (!controller.signal.aborted) {
        const sample = new Race(data, 'challengers', 1, 0).snapshot(0)
        setContent({ data, sample })
      }
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setContent({ error: error.message })
    })
    return () => controller.abort()
  }, [request])

  return (
    <main className="diagnostics">
      <h1>Jerry’s Duck Derby</h1>
      <p>Phase 1 foundation check</p>
      <section aria-labelledby="data-title">
        <h2 id="data-title">Race data</h2>
        {content === null && <p role="status">Checking race data…</p>}
        {content && 'data' in content && (
          <>
            <p role="status">
              {content.data.stories.filter(story => story.enabled).length} enabled stories ·{' '}
              {content.data.opponents.filter(opponent => opponent.enabled).length} enabled opponents
            </p>
            <p data-testid="sample-race">
              {content.sample.story.title} · {content.sample.racers.map(racer => racer.name).join(', ')}
            </p>
            {content.data.warnings.length > 0 && (
              <ul>{content.data.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
            )}
          </>
        )}
        {content && 'error' in content && (
          <>
            <p role="alert">{content.error}</p>
            <button onClick={() => { setContent(null); setRequest(value => value + 1) }}>Retry race data</button>
          </>
        )}
      </section>
      <GraphicsProbe />
    </main>
  )
}

const params = new URLSearchParams(location.search)
createRoot(document.getElementById('root')!).render(
  params.has('models') ? <ModelReview /> : params.has('diagnostics') ? <FoundationCheck /> : <DuckDash />,
)
