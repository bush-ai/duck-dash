import { useLayoutEffect, useMemo, useRef } from 'react'
import type { RaceSnapshot } from '../race/race'

export function Passage({ snapshot }: { snapshot: RaceSnapshot }) {
  const viewport = useRef<HTMLDivElement>(null)
  const current = useRef<HTMLSpanElement>(null)
  const { text } = snapshot.story
  const tokens = useMemo(() => [...text.matchAll(/\S+| +/g)], [text])

  useLayoutEffect(() => {
    const panel = viewport.current
    const caret = current.current
    if (!panel || !caret) return
    const panelBounds = panel.getBoundingClientRect()
    const lineBounds = caret.getBoundingClientRect()
    const visibleTop = lineBounds.top - panelBounds.top
    if (visibleTop < 0 || lineBounds.bottom > panelBounds.bottom - 2) {
      panel.scrollTop += visibleTop
    }
  }, [snapshot.accepted, text, snapshot.phase])

  if (snapshot.phase === 'paused') return <p className="paused-passage">Resume to reveal the passage.</p>

  return (
    <div className="passage-scroll" ref={viewport}>
      <p className="sr-only" id="accessible-passage">{text}</p>
      <div aria-hidden="true" className="passage" data-testid="passage">
        {tokens.map(token => (
          <span key={token.index} className={token[0][0] === ' ' ? undefined : 'passage-word'}>
            {[...token[0]].map((character, offset) => {
              const index = token.index! + offset
              const className = index < snapshot.accepted ? 'matched'
                : index === snapshot.accepted ? 'caret' + (snapshot.error ? ' mistyped' : '') : undefined
              return <span key={index} className={className}
                ref={index === snapshot.accepted ? current : undefined}>{character}</span>
            })}
          </span>
        ))}
      </div>
    </div>
  )
}
