import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import type { RaceInput } from '../race/race'

const buffer = '\u00a0'
const printable = /^[\x20-\x7e]$/

function resetField(field: HTMLInputElement) {
  field.value = buffer
  field.setSelectionRange(buffer.length, buffer.length)
}

function timestamp(event: Event) {
  const now = performance.now()
  return event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now
}

type Props = {
  onType: (input: RaceInput, time: number) => void
  onPause: () => void
  onBlur: () => void
  describedBy: string
}

export const TypingField = forwardRef<HTMLInputElement, Props>(function TypingField(
  { onType, onPause, onBlur, describedBy }, ref,
) {
  const input = useRef<HTMLInputElement>(null)
  const handlers = useRef(onType)
  handlers.current = onType
  useImperativeHandle(ref, () => input.current!, [])

  useEffect(() => {
    const field = input.current!
    let sessionComposition = false
    let repeat = false
    let duplicateComposition: string | null = null
    const send = (message: RaceInput, event: Event) => handlers.current(message, timestamp(event))

    function decode(event: InputEvent) {
      if (sessionComposition || event.isComposing || repeat) return
      if (event.inputType === 'insertCompositionText' || event.inputType === 'insertFromComposition') return
      if (event.inputType === 'deleteContentBackward') {
        send({ kind: 'backspace' }, event)
        return
      }
      if (event.inputType !== 'insertText' || event.data?.length !== 1 || !printable.test(event.data)) return
      if (duplicateComposition === event.data) {
        duplicateComposition = null
        return
      }
      send({ kind: 'character', value: event.data }, event)
    }

    function before(event: InputEvent) {
      if (sessionComposition || event.isComposing || !event.cancelable) return
      event.preventDefault()
      decode(event)
      resetField(field)
    }

    function after(event: InputEvent) {
      if (sessionComposition || event.isComposing) return
      decode(event)
      resetField(field)
    }

    function compositionStart() {
      duplicateComposition = null
      sessionComposition = true
    }

    function compositionEnd(event: CompositionEvent) {
      if (!sessionComposition) return
      sessionComposition = false
      if (event.data.length === 1 && printable.test(event.data)) {
        duplicateComposition = event.data
        send({ kind: 'character', value: event.data }, event)
        queueMicrotask(() => { duplicateComposition = null })
      }
      resetField(field)
    }

    function keydown(event: KeyboardEvent) {
      duplicateComposition = null
      repeat = event.repeat
    }

    function keyup() {
      repeat = false
    }

    function focus() {
      repeat = false
      sessionComposition = false
      duplicateComposition = null
      resetField(field)
    }

    function reject(event: Event) {
      event.preventDefault()
    }

    field.addEventListener('beforeinput', before)
    field.addEventListener('input', after)
    field.addEventListener('compositionstart', compositionStart)
    field.addEventListener('compositionend', compositionEnd)
    field.addEventListener('keydown', keydown)
    field.addEventListener('keyup', keyup)
    field.addEventListener('focus', focus)
    field.addEventListener('paste', reject)
    field.addEventListener('drop', reject)
    field.addEventListener('cut', reject)
    return () => {
      field.removeEventListener('beforeinput', before)
      field.removeEventListener('input', after)
      field.removeEventListener('compositionstart', compositionStart)
      field.removeEventListener('compositionend', compositionEnd)
      field.removeEventListener('keydown', keydown)
      field.removeEventListener('keyup', keyup)
      field.removeEventListener('focus', focus)
      field.removeEventListener('paste', reject)
      field.removeEventListener('drop', reject)
      field.removeEventListener('cut', reject)
    }
  }, [])

  return (
    <input
      ref={input} className="typing-field"
      type="text" aria-label="Type the race passage" aria-describedby={describedBy}
      autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
      defaultValue={buffer} onBlur={onBlur}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onPause() } }}
    />
  )
})
