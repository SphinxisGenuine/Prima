import { useEffect, useRef, useState } from 'react'
import { useFluidEnergy } from './components/useFluidEnergy'

const TRACK_SRC = '/gustavo-santaolalla-endless-flight-babel-soundtrack-ylnuun.mp3'
const TARGET_VOLUME = 0.015 // Whisper-soft ambient background texture
const FADE_IN_MS = 2500 // 2.5s initial fade-in
const FADE_OUT_MS = 600
const CROSSFADE_SEC = 4 // 4s overlap at the loop point

export function AmbientAudio() {
  const [enabled, setEnabled] = useState(false)
  const fluidEnergy = useFluidEnergy()
  const enabledRef = useRef(false)
  const decksRef = useRef<[HTMLAudioElement, HTMLAudioElement] | null>(null)
  const activeIdxRef = useRef<0 | 1>(0)
  const crossfadingRef = useRef(false)
  const rafRef = useRef(0)

  // Fade state for initial turn-on / turn-off
  const masterFadeRef = useRef({ from: 0, to: 0, start: 0, dur: 0, active: false })
  // Crossfade state between deck 0 and deck 1
  const loopFadeRef = useRef({ fromIdx: 0 as 0 | 1, toIdx: 1 as 0 | 1, start: 0, active: false })

  useEffect(() => {
    const a = new Audio(TRACK_SRC)
    const b = new Audio(TRACK_SRC)
    a.preload = 'metadata'
    b.preload = 'metadata'
    a.volume = 0
    b.volume = 0
    decksRef.current = [a, b]

    const tick = (now: number) => {
      const decks = decksRef.current
      if (!decks) return

      const activeIdx = activeIdxRef.current
      const activeDeck = decks[activeIdx]

      // Compute master envelope (0..TARGET_VOLUME)
      let master = enabledRef.current ? TARGET_VOLUME : 0
      const mf = masterFadeRef.current
      if (mf.active) {
        const t = Math.min(1, (now - mf.start) / mf.dur)
        // Smooth ease-in-out
        const eased = t * t * (3 - 2 * t)
        master = mf.from + (mf.to - mf.from) * eased
        if (t >= 1) {
          mf.active = false
          if (mf.to === 0) {
            decks[0].pause()
            decks[1].pause()
            crossfadingRef.current = false
            loopFadeRef.current.active = false
          }
        }
      }

      // Trigger crossfade near end of track
      if (
        enabledRef.current &&
        !crossfadingRef.current &&
        Number.isFinite(activeDeck.duration) &&
        activeDeck.duration > CROSSFADE_SEC * 2 &&
        activeDeck.currentTime >= activeDeck.duration - CROSSFADE_SEC
      ) {
        const nextIdx: 0 | 1 = activeIdx === 0 ? 1 : 0
        const nextDeck = decks[nextIdx]
        nextDeck.currentTime = 0
        nextDeck.volume = 0
        nextDeck.play().catch(() => {})
        crossfadingRef.current = true
        loopFadeRef.current = { fromIdx: activeIdx, toIdx: nextIdx, start: now, active: true }
      }

      // Apply volumes
      const lf = loopFadeRef.current
      if (lf.active) {
        const t = Math.min(1, (now - lf.start) / (CROSSFADE_SEC * 1000))
        // Equal-power-like smooth curve
        const outGain = Math.cos(t * Math.PI * 0.5)
        const inGain = Math.sin(t * Math.PI * 0.5)
        decks[lf.fromIdx].volume = Math.max(0, Math.min(1, master * outGain))
        decks[lf.toIdx].volume = Math.max(0, Math.min(1, master * inGain))
        if (t >= 1) {
          decks[lf.fromIdx].pause()
          decks[lf.fromIdx].currentTime = 0
          activeIdxRef.current = lf.toIdx
          lf.active = false
          crossfadingRef.current = false
        }
      } else {
        decks[activeIdx].volume = Math.max(0, Math.min(1, master))
      }

      if (enabledRef.current || mf.active || lf.active) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = 0
      }
    }

    const startLoopIfNeeded = () => {
      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(tick)
      }
    }

    ;(a as HTMLAudioElement & { _startLoop?: () => void })._startLoop = startLoopIfNeeded

    return () => {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      a.pause()
      b.pause()
      decksRef.current = null
    }
  }, [])

  const toggleAudio = () => {
    const decks = decksRef.current
    if (!decks) return
    const next = !enabled
    setEnabled(next)
    enabledRef.current = next

    const now = performance.now()
    const activeDeck = decks[activeIdxRef.current]

    if (next) {
      activeDeck.play().catch(() => {})
      masterFadeRef.current = {
        from: activeDeck.volume,
        to: TARGET_VOLUME,
        start: now,
        dur: FADE_IN_MS,
        active: true,
      }
    } else {
      masterFadeRef.current = {
        from: activeDeck.volume,
        to: 0,
        start: now,
        dur: FADE_OUT_MS,
        active: true,
      }
    }

    const startLoop = (decks[0] as HTMLAudioElement & { _startLoop?: () => void })._startLoop
    startLoop?.()
  }

  const ringAlpha = (enabled ? 0.22 : 0.08) + fluidEnergy * 0.28
  const ringSpread = 12 + fluidEnergy * 16

  return (
    <button
      type="button"
      className={`audio-toggle${enabled ? ' on' : ''}`}
      onClick={toggleAudio}
      style={{
        boxShadow: `0 0 ${ringSpread.toFixed(1)}px rgba(217, 169, 91, ${ringAlpha.toFixed(3)}), inset 0 1px 0 rgba(255, 248, 231, 0.08)`,
      }}
      aria-label={enabled ? 'Mute ambient music' : 'Play ambient music'}
      title={enabled ? 'Mute music' : 'Play music'}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        {enabled ? (
          <>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </>
        ) : (
          <>
            <line x1="22" y1="9" x2="16" y2="15" />
            <line x1="16" y1="9" x2="22" y2="15" />
          </>
        )}
      </svg>
    </button>
  )
}
