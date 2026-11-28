import { useEffect, useRef } from 'react'

interface PullCordProps {
  visible: boolean
  revealed: boolean
  onPull: () => void
  scrollVelocityRef?: React.MutableRefObject<number>
}

const REST_LENGTH = 160
const ANCHOR_X = 80
const PULL_THRESHOLD = 44

export function PullCord({ visible, revealed, onPull, scrollVelocityRef }: PullCordProps) {
  const pathRef = useRef<SVGPathElement>(null)
  const knobRef = useRef<SVGGElement>(null)
  const labelRef = useRef<SVGTextElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const pullBufferRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const onPullRef = useRef(onPull)
  useEffect(() => {
    onPullRef.current = onPull
  }, [onPull])

  const audioLoadedRef = useRef(false)

  useEffect(() => {
    if (!visible || audioLoadedRef.current) return
    audioLoadedRef.current = true

    let cancelled = false
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = AudioCtx ? new AudioCtx() : null
    audioCtxRef.current = ctx

    if (ctx) {
      fetch('/Light%20Switch%20Pull.mp3')
        .then((r) => r.arrayBuffer())
        .then((arr) => ctx.decodeAudioData(arr))
        .then((buffer) => {
          if (cancelled) return
          const data = buffer.getChannelData(0)
          let firstSound = 0
          for (let i = 0; i < data.length; i++) {
            if (Math.abs(data[i]) > 0.015) {
              firstSound = Math.max(0, i / buffer.sampleRate - 0.004)
              break
            }
          }
          pullBufferRef.current = { buffer, offset: firstSound }
        })
        .catch(() => {})
    }

    return () => {
      cancelled = true
      audioLoadedRef.current = false
      ctx?.close().catch(() => {})
      audioCtxRef.current = null
      pullBufferRef.current = null
    }
  }, [visible])

  const triggerPull = () => {
    const ctx = audioCtxRef.current
    const decoded = pullBufferRef.current
    if (ctx && decoded) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {})
      }
      const now = ctx.currentTime
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()

      source.buffer = decoded.buffer
      filter.type = 'lowpass'
      filter.frequency.value = 1100
      filter.Q.value = 0.7

      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.055, now + 0.008)

      source.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      source.start(0, decoded.offset)
    }
    onPullRef.current()
  }

  const physRef = useRef({
    dx: 0,
    dy: 0,
    vx: 0,
    vy: 0,
    midX: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    triggered: false,
    moved: false,
  })

  // Give the cord a natural sway when it appears
  useEffect(() => {
    if (visible) {
      const p = physRef.current
      p.dy = -30
      p.vy = 4.5
      p.vx = 3.2
    }
  }, [visible])

  // 60fps spring-pendulum physics loop while visible
  useEffect(() => {
    if (!visible) return

    let rafId = 0
    let lastTime = performance.now()

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 16.667, 2.5)
      lastTime = now
      const p = physRef.current

      if (!p.dragging) {
        // Gentle ambient micro-sway + scroll-velocity draft + spring-damper restoration
        const breeze = Math.sin(now * 0.0017) * 0.035 + Math.cos(now * 0.0011) * 0.015
        let scrollDraft = 0
        if (scrollVelocityRef && Math.abs(scrollVelocityRef.current) > 0.05) {
          scrollDraft = Math.max(-0.9, Math.min(0.9, -scrollVelocityRef.current * 0.015))
          scrollVelocityRef.current *= Math.pow(0.88, dt)
        }
        const ax = -0.075 * p.dx + breeze + scrollDraft
        const ay = -0.14 * p.dy
        p.vx = (p.vx + ax * dt) * Math.pow(0.925, dt)
        p.vy = (p.vy + ay * dt) * Math.pow(0.89, dt)
        p.dx += p.vx * dt
        p.dy += p.vy * dt
      }

      // Curve midpoint lags slightly behind tip for realistic thread whip
      const targetMid = p.dx * 0.45 - p.vx * 1.1
      p.midX += (targetMid - p.midX) * Math.min(1, 0.28 * dt)

      const tipX = ANCHOR_X + p.dx
      const tipY = REST_LENGTH + p.dy
      const ctrlX = ANCHOR_X + p.midX
      const ctrlY = tipY * 0.52

      if (pathRef.current) {
        pathRef.current.setAttribute('d', `M ${ANCHOR_X} 5 Q ${ctrlX.toFixed(2)} ${ctrlY.toFixed(2)} ${tipX.toFixed(2)} ${tipY.toFixed(2)}`)
      }
      if (knobRef.current) {
        const tilt = Math.max(-22, Math.min(22, -p.dx * 0.35 + p.vx * 0.9))
        knobRef.current.setAttribute(
          'transform',
          `translate(${tipX.toFixed(2)}, ${tipY.toFixed(2)}) rotate(${tilt.toFixed(2)})`,
        )
      }
      if (labelRef.current) {
        labelRef.current.setAttribute('x', tipX.toFixed(2))
        labelRef.current.setAttribute('y', (tipY + 42).toFixed(2))
      }

      rafId = requestAnimationFrame(step)
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [visible, scrollVelocityRef])

  const handlePointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!visible) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = physRef.current
    p.dragging = true
    p.startX = e.clientX - p.dx
    p.startY = e.clientY - p.dy
    p.triggered = false
    p.moved = false
    p.vx = 0
    p.vy = 0
  }

  const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const p = physRef.current
    if (!p.dragging) return
    const rawDx = e.clientX - p.startX
    const rawDy = e.clientY - p.startY
    if (Math.hypot(rawDx, rawDy) > 6) p.moved = true

    p.dx = Math.max(-55, Math.min(55, rawDx * 0.72))
    p.dy = Math.max(-12, Math.min(92, rawDy * 0.82))

    if (!p.triggered && p.dy >= PULL_THRESHOLD) {
      p.triggered = true
      triggerPull()
    }
  }

  const handlePointerUp = (e: React.PointerEvent<SVGGElement>) => {
    const p = physRef.current
    if (!p.dragging) return
    p.dragging = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if capture already released
    }

    if (!p.moved && !p.triggered) {
      // Quick click/tap: give a crisp downward tug & side jiggle
      p.vy = 11.5
      p.vx = (Math.random() > 0.5 ? 1 : -1) * 4.5
      triggerPull()
    } else {
      // Release snap jiggle
      p.vy = -p.dy * 0.16
      p.vx = -p.dx * 0.12
    }
  }

  const handlePointerEnter = () => {
    const p = physRef.current
    if (!p.dragging) {
      p.vx += p.dx >= 0 ? -2.4 : 2.4
    }
  }

  return (
    <div className={`pull-cord-wrap${visible ? ' visible' : ''}`} aria-hidden={!visible}>
      <svg
        className="pull-cord-svg"
        viewBox="0 0 160 320"
        width="160"
        height="320"
        role="button"
        tabIndex={visible ? 0 : -1}
        aria-label={revealed ? 'Pull cord to dim extra text' : 'Pull cord to reveal more text'}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            physRef.current.vy = 11.5
            physRef.current.vx = 4
            triggerPull()
          }
        }}
      >
        <defs>
          <linearGradient id="cordGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d9a95b" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#f3e3c3" stopOpacity="0.98" />
          </linearGradient>
          <radialGradient id="beadGrad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFF8E7" />
            <stop offset="45%" stopColor="#d9a95b" />
            <stop offset="100%" stopColor="#8f6324" />
          </radialGradient>
        </defs>

        {/* Minimal brushed-brass ceiling rose / lamp canopy */}
        <g aria-hidden="true">
          <ellipse cx={ANCHOR_X} cy="2" rx="22" ry="5" fill="rgba(0,0,0,0.45)" />
          <path
            d={`M ${ANCHOR_X - 18} 0 Q ${ANCHOR_X} 10 ${ANCHOR_X + 18} 0 Z`}
            fill="url(#beadGrad)"
            stroke="rgba(255,248,231,0.28)"
            strokeWidth="0.6"
          />
          <rect x={ANCHOR_X - 4} y="3" width="8" height="4" rx="1.5" fill="#c9923e" />
        </g>

        {/* Braided hanging thread */}
        <path
          ref={pathRef}
          d={`M ${ANCHOR_X} 5 Q ${ANCHOR_X} ${REST_LENGTH * 0.5} ${ANCHOR_X} ${REST_LENGTH}`}
          fill="none"
          stroke="url(#cordGrad)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Weighted brass/gold lamp pull handle + generous hit target */}
        <g
          ref={knobRef}
          className="pull-knob"
          transform={`translate(${ANCHOR_X}, ${REST_LENGTH})`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerEnter={handlePointerEnter}
        >
          {/* Invisible larger touch/mouse grab area */}
          <circle cx="0" cy="10" r="28" fill="transparent" />
          {/* Top collar */}
          <rect x="-3.5" y="-2" width="7" height="5" rx="2" fill="#d9a95b" />
          {/* Acorn / teardrop lamp weight */}
          <path
            d="M -6 3 C -7 12, -5 20, 0 23 C 5 20, 7 12, 6 3 Z"
            fill="url(#beadGrad)"
            stroke="rgba(255,248,231,0.4)"
            strokeWidth="0.7"
          />
          <circle cx="0" cy="24.5" r="2.2" fill="#f3e3c3" />
        </g>

        <text
          ref={labelRef}
          x={ANCHOR_X}
          y={REST_LENGTH + 42}
          textAnchor="middle"
          className={`pull-label${revealed ? ' hidden' : ''}`}
        >
          PULL
        </text>
      </svg>
    </div>
  )
}
