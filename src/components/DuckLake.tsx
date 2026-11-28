import { useEffect, useRef, useState } from 'react'

const MAX_DUCKS = 8
// In public/duck.png, the duck faces down-left (~136 deg = 2.37 rad from +X)
const DUCK_IMG_HEADING = (136 * Math.PI) / 180

const DUCK_THOUGHTS = [
  'If I dive, am I a submarine?',
  'Bread. Bread. Bread. Bread.',
  "Do fish know they're wet?",
  "I'm not floating, I'm choosing not to sink.",
  'Quack. No, I meant it that time.',
  'That cloud looks like bread.',
  "Plot twist: I'm the one watching you.",
  'Big puddle or small lake?',
  'Forgot why I swam over here.',
]

interface DuckEntity {
  x: number
  y: number
  angle: number
  speed: number
  size: number
  seed: number
  bornAt: number
  rippleTimer: number
  wakeSide: 1 | -1
}

interface DuckLakeProps {
  onEmitRipple?: (u: number, v: number, strength?: number) => void
  scrollVelocityRef?: React.MutableRefObject<number>
}

export function DuckLake({ onEmitRipple, scrollVelocityRef }: DuckLakeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ducksRef = useRef<DuckEntity[]>([])
  const duckImgRef = useRef<HTMLImageElement | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const quackBufRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const emitRippleRef = useRef(onEmitRipple)
  const thoughtTimerRef = useRef<number | null>(null)
  const lastThoughtIdxRef = useRef(-1)
  const activeDuckRef = useRef<DuckEntity | null>(null)
  const thoughtElRef = useRef<HTMLDivElement>(null)
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  })
  const pendingRippleRef = useRef<{ x: number; y: number } | null>(null)
  const [count, setCount] = useState(0)
  const [thought, setThought] = useState<{ text: string; visible: boolean } | null>(null)

  useEffect(() => {
    emitRippleRef.current = onEmitRipple
  }, [onEmitRipple])

  useEffect(() => {
    const img = new Image()
    img.src = '/duck.png'
    duckImgRef.current = img

    let cancelled = false
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const audioCtx = AudioCtx ? new AudioCtx() : null
    audioCtxRef.current = audioCtx

    if (audioCtx) {
      fetch('/duck%20quuack.mp3')
        .then((r) => r.arrayBuffer())
        .then((arr) => audioCtx.decodeAudioData(arr))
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
          quackBufRef.current = { buffer, offset: firstSound }
        })
        .catch(() => {})
    }

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(parent.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(parent.clientHeight * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    let rafId = 0
    let lastNow = performance.now()
    let inView = false

    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting)
        if (inView) lastNow = performance.now()
      },
      { rootMargin: '120px 0px' },
    )
    observer.observe(canvas)

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick)
      if (document.hidden || !inView) {
        lastNow = now
        return
      }

      const parent = canvas.parentElement
      if (!parent) return
      const w = parent.clientWidth
      const h = parent.clientHeight
      if (w === 0 || h === 0) return

      const dt = Math.min((now - lastNow) / 1000, 0.05)
      lastNow = now

      ctx.clearRect(0, 0, w, h)

      const ducks = ducksRef.current
      const duckImg = duckImgRef.current
      const imgReady = Boolean(duckImg && duckImg.complete && duckImg.naturalWidth > 0)
      const ptr = pointerRef.current
      const pendingRipple = pendingRippleRef.current
      if (pendingRipple) pendingRippleRef.current = null
      const scrollVel = scrollVelocityRef ? scrollVelocityRef.current : 0
      const absScroll = Math.abs(scrollVel)
      const rippleInterval = Math.max(0.16, 0.36 - Math.min(0.2, absScroll * 0.015))

      for (let i = 0; i < ducks.length; i++) {
        const d = ducks[i]
        const age = (now - d.bornAt) / 1000

        if (pendingRipple && Math.hypot(pendingRipple.x - d.x, pendingRipple.y - d.y) < 160) {
          d.angle =
            Math.atan2(pendingRipple.y - d.y, pendingRipple.x - d.x) +
            (Math.random() - 0.5) * 0.4
        }

        // Scroll-synced water tilt: nudge duck headings gently with scroll momentum
        if (absScroll > 0.05) {
          const tiltNudge = Math.max(-1.4, Math.min(1.4, scrollVel * 0.03))
          d.angle += tiltNudge * dt
        }

        // Smooth random wandering
        const wander =
          Math.sin(age * 1.15 + d.seed) * 0.9 + Math.cos(age * 0.55 + d.seed * 2.1) * 0.55
        d.angle += wander * dt

        // Subtly bank away when pointer glides nearby
        if (ptr.active) {
          const dxPtr = d.x - ptr.x
          const dyPtr = d.y - ptr.y
          const distPtr = Math.hypot(dxPtr, dyPtr)
          if (distPtr > 1 && distPtr < 110) {
            const awayAngle = Math.atan2(dyPtr, dxPtr)
            let diff = awayAngle - d.angle
            while (diff > Math.PI) diff -= Math.PI * 2
            while (diff < -Math.PI) diff += Math.PI * 2
            const strength = (1 - distPtr / 110) * 3.4
            d.angle += diff * Math.min(1, strength * dt)
          }
        }

        let vx = Math.cos(d.angle) * d.speed
        let vy = Math.sin(d.angle) * d.speed
        let nextX = d.x + vx * dt
        let nextY = d.y + vy * dt

        // Keep ducks strictly inside the lake box and bounce off walls cleanly
        const pad = d.size * 0.46
        if (nextX < pad) {
          nextX = pad
          vx = Math.abs(vx)
          d.angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.35
        } else if (nextX > w - pad) {
          nextX = w - pad
          vx = -Math.abs(vx)
          d.angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.35
        }
        if (nextY < pad) {
          nextY = pad
          vy = Math.abs(vy)
          d.angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.35
        } else if (nextY > h - pad) {
          nextY = h - pad
          vy = -Math.abs(vy)
          d.angle = Math.atan2(vy, vx) + (Math.random() - 0.5) * 0.35
        }

        d.x = nextX
        d.y = nextY

        // V-shaped alternating left/right micro-ripples behind the duck
        d.rippleTimer += dt
        if (d.rippleTimer >= rippleInterval) {
          d.rippleTimer = 0
          const cosA = Math.cos(d.angle)
          const sinA = Math.sin(d.angle)
          const tailX = d.x - cosA * (d.size * 0.28)
          const tailY = d.y - sinA * (d.size * 0.28)
          const perpX = -sinA
          const perpY = cosA
          const wakeX = tailX + perpX * d.wakeSide * (d.size * 0.18)
          const wakeY = tailY + perpY * d.wakeSide * (d.size * 0.18)
          d.wakeSide = d.wakeSide === 1 ? -1 : 1
          emitRippleRef.current?.(wakeX / w, 1 - wakeY / h, 0.18)
        }

        // Draw duck with soft water shadow & gentle paddle sway
        const spawnScale = Math.min(1, age * 4)
        const paddleTilt = Math.sin(age * 5.5 + d.seed) * 0.06

        ctx.save()
        ctx.translate(d.x, d.y)

        ctx.beginPath()
        ctx.ellipse(
          2,
          4,
          d.size * 0.34 * spawnScale,
          d.size * 0.26 * spawnScale,
          d.angle,
          0,
          Math.PI * 2,
        )
        ctx.fillStyle = 'rgba(10, 2, 5, 0.35)'
        ctx.fill()

        ctx.rotate(d.angle - DUCK_IMG_HEADING + paddleTilt)
        ctx.scale(spawnScale, spawnScale)

        if (imgReady && duckImg) {
          const aspect = duckImg.naturalWidth / duckImg.naturalHeight
          const drawH = d.size
          const drawW = drawH * aspect
          ctx.drawImage(duckImg, -drawW / 2, -drawH / 2, drawW, drawH)
        }
        ctx.restore()
      }

      // Keep the thought bubble following the active duck at 60fps
      const activeDuck = activeDuckRef.current
      const thoughtEl = thoughtElRef.current
      if (activeDuck && thoughtEl) {
        const xPct = Math.max(20, Math.min(80, (activeDuck.x / w) * 100))
        const yPct = Math.max(18, Math.min(84, ((activeDuck.y - 32) / h) * 100))
        thoughtEl.style.left = `${xPct.toFixed(2)}%`
        thoughtEl.style.top = `${yPct.toFixed(2)}%`
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      observer.disconnect()
      window.removeEventListener('resize', resize)
      if (thoughtTimerRef.current !== null) window.clearTimeout(thoughtTimerRef.current)
      audioCtx?.close().catch(() => {})
      audioCtxRef.current = null
      quackBufRef.current = null
    }
  }, [scrollVelocityRef])

  const playQuack = () => {
    const ctx = audioCtxRef.current
    const decoded = quackBufRef.current
    if (!ctx || !decoded) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    source.buffer = decoded.buffer
    source.playbackRate.value = 0.94 + Math.random() * 0.1
    filter.type = 'lowpass'
    filter.frequency.value = 1350
    filter.Q.value = 0.6

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.055, now + 0.012)

    source.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    source.start(0, decoded.offset)
  }

  const showRandomThought = (duck: DuckEntity) => {
    let idx = Math.floor(Math.random() * DUCK_THOUGHTS.length)
    if (idx === lastThoughtIdxRef.current) {
      idx = (idx + 1) % DUCK_THOUGHTS.length
    }
    lastThoughtIdxRef.current = idx
    activeDuckRef.current = duck

    setThought({ text: DUCK_THOUGHTS[idx], visible: true })

    if (thoughtTimerRef.current !== null) window.clearTimeout(thoughtTimerRef.current)
    thoughtTimerRef.current = window.setTimeout(() => {
      setThought((prev) => (prev ? { ...prev, visible: false } : null))
    }, 4500)
  }

  const handleLakeClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const w = rect.width || 1
    const h = rect.height || 1

    // If user clicked directly on an existing duck, quack + show a thought + nudge it forward
    const hitDuck = ducksRef.current.find((d) => Math.hypot(x - d.x, y - d.y) <= d.size * 0.48)
    if (hitDuck) {
      playQuack()
      showRandomThought(hitDuck)
      pendingRippleRef.current = { x: hitDuck.x, y: hitDuck.y }
      emitRippleRef.current?.(hitDuck.x / w, 1 - hitDuck.y / h, 0.55)
      return
    }

    // Nudge nearby ducks curiously toward the click ripple on next frame
    pendingRippleRef.current = { x, y }

    // Otherwise spawn a new duck inside the bounds (up to 8 max)
    if (ducksRef.current.length >= MAX_DUCKS) return
    const size = 50 + Math.random() * 10
    const pad = size * 0.46
    ducksRef.current.push({
      x: Math.max(pad, Math.min(w - pad, x)),
      y: Math.max(pad, Math.min(h - pad, y)),
      angle: Math.random() * Math.PI * 2,
      speed: 34 + Math.random() * 18,
      size,
      seed: Math.random() * 100,
      bornAt: performance.now(),
      rippleTimer: 0.2,
      wakeSide: 1,
    })
    playQuack()
    setCount(ducksRef.current.length)
  }

  return (
    <div
      className="duck-lake-overlay"
      onClick={handleLakeClick}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        pointerRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        }
      }}
      onMouseLeave={() => {
        pointerRef.current.active = false
      }}
      role="button"
      tabIndex={0}
      aria-label={`Click to spawn or quack a duck in the lake (${count} of ${MAX_DUCKS})`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          if (ducksRef.current.length >= MAX_DUCKS || !canvasRef.current) return
          const w = canvasRef.current.clientWidth || 320
          const h = canvasRef.current.clientHeight || 320
          ducksRef.current.push({
            x: w * (0.25 + Math.random() * 0.5),
            y: h * (0.25 + Math.random() * 0.5),
            angle: Math.random() * Math.PI * 2,
            speed: 34 + Math.random() * 18,
            size: 50 + Math.random() * 10,
            seed: Math.random() * 100,
            bornAt: performance.now(),
            rippleTimer: 0.2,
            wakeSide: 1,
          })
          playQuack()
          setCount(ducksRef.current.length)
        }
      }}
    >
      <canvas ref={canvasRef} className="duck-lake-canvas" />
      {thought && (
        <div
          ref={thoughtElRef}
          className={`duck-thought${thought.visible ? ' show' : ''}`}
          role="status"
          aria-live="polite"
        >
          {thought.text}
        </div>
      )}
      <span className={`duck-lake-hint${count > 0 ? ' subtle' : ''}`}>
        {count === 0 ? 'CLICK TO SPAWN DUCK' : `${count} / ${MAX_DUCKS}`}
      </span>
    </div>
  )
}
