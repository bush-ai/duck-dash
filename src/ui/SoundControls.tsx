import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import type { SoundSettings } from '../audio/sound-settings'

type Props = {
  sound: SoundSettings
  onChange: (sound: SoundSettings) => void
}

// Keeping focus where it is means a click never interrupts typing.
const keepFocus = (event: MouseEvent) => event.preventDefault()

export const SoundControls = forwardRef<HTMLDivElement, Props>(function SoundControls({ sound, onChange }, ref) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLButtonElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  // The volume before the current slider move, so sliding down to zero can be undone by unmuting.
  const before = useRef(sound.volume)
  const popoverId = useId()
  const percent = sound.muted ? 0 : Math.round(sound.volume * 100)
  useImperativeHandle(ref, () => root.current!, [])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    // Runs ahead of the race's own Escape key, so closing this doesn't also pause.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (root.current?.contains(document.activeElement)) arrow.current?.focus()
      setOpen(false)
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])

  function slide(value: number) {
    onChange(value === 0 ? { volume: before.current, muted: true } : { volume: value / 100, muted: false })
  }

  const remember = () => { before.current = sound.volume }

  return (
    <div ref={root} className={'sound-controls' + (sound.muted ? ' muted' : '')} role="group" aria-label="Sound">
      <button type="button" className="sound-mute" title={sound.muted ? 'Unmute' : 'Mute'}
        onMouseDown={keepFocus} onClick={() => onChange({ ...sound, muted: !sound.muted })}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
          {sound.muted ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />}
        </svg>
        <span>{sound.muted ? 'Muted' : 'Volume'}</span>
        <span className="sr-only">{sound.muted ? ', unmute' : ', mute'}</span>
      </button>
      <button ref={arrow} type="button" className="sound-arrow" aria-label="Volume slider"
        aria-expanded={open} aria-controls={popoverId} onMouseDown={keepFocus}
        onClick={event => {
          setOpen(!open)
          // A keyboard press has no click count. Go straight to the slider, since typing isn't being interrupted.
          if (!open && event.detail === 0) requestAnimationFrame(() => slider.current?.focus())
        }}>
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg>
      </button>
      <div id={popoverId} className="sound-popover" hidden={!open}>
        <input ref={slider} type="range" min={0} max={100} step={1} value={percent} aria-label="Volume"
          aria-valuetext={sound.muted ? 'Muted' : percent + '%'}
          onPointerDown={remember} onFocus={remember}
          onChange={event => slide(Number(event.target.value))} />
        <output>{percent}%</output>
      </div>
    </div>
  )
})
