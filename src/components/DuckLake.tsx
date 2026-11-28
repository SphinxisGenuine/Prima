import { useEffect, useRef, useState } from 'react'

const MAX_DUCKS = 5
// In public/duck.png, the duck faces down-left (~136 deg = 2.37 rad from +X)
const DUCK_IMG_HEADING = (136 * Math.PI) / 180

interface DuckEntity {
  x: number
  y: number
  angle: number
  speed: number
  size: number
  seed: number
  bornAt: number
  rippleTimer: number
}

interface DuckLakeProps {
  onEmitRipple?: (u: number, v: number, strength?: number) => void
}

export function DuckLake({ onEmitRipple }: DuckLakeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const ducksRef = useRef<DuckEntity[]>([])
  const duckImgRef = useRef<HTMLImageElement | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const quackBufRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const emitRippleRef = useRef(onEmitRipple)
  const [count, setCount] = useState(0)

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

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick)
      if (document.hidden) {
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

      for (let i = 0; i < ducks.length; i++) {
        const d = ducks[i]
        const age = (now - d.bornAt) / 1000

        // Smooth random wandering + gentle edge steering
        const wander =
          Math.sin(age * 1.15 + d.seed) * 0.9 + Math.cos(age * 0.55 + d.seed * 2.1) * 0.55
        d.angle += wander * dt

        const margin = 44
        let steerX = Math.cos(d.angle)
        let steerY = Math.sin(d.angle)
        if (d.x < margin) steerX += (margin - d.x) * 0.06
        if (d.x > w - margin) steerX -= (d.x - (w - margin)) * 0.06
        if (d.y < margin) steerY += (margin - d.y) * 0.06
        if (d.y > h - margin) steerY -= (d.y - (h - margin)) * 0.06

        const targetAngle = Math.atan2(steerY, steerX)
        let diff = targetAngle - d.angle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        d.angle += diff * Math.min(1, 3.2 * dt)

        d.x = Math.max(22, Math.min(w - 22, d.x + Math.cos(d.angle) * d.speed * dt))
        d.y = Math.max(22, Math.min(h - 22, d.y + Math.sin(d.angle) * d.speed * dt))

        // Emit subtle real WebGL fluid ripples as the duck swims
        d.rippleTimer += dt
        if (d.rippleTimer >= 0.72) {
          d.rippleTimer = 0
          const tailX = d.x - Math.cos(d.angle) * (d.size * 0.25)
          const tailY = d.y - Math.sin(d.angle) * (d.size * 0.25)
          emitRippleRef.current?.(tailX / w, 1 - tailY / h, 0.28)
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
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      audioCtx?.close().catch(() => {})
      audioCtxRef.current = null
      quackBufRef.current = null
    }
  }, [])

  const playQuack = () => {
    const ctx = audioCtxRef.current
    const decoded = quackBufRef.current
    if (!ctx || !decoded) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()

    source.buffer = decoded.buffer
    source.playbackRate.value = 0.95 + Math.random() * 0.12
    filter.type = 'lowpass'
    filter.frequency.value = 2600
    gain.gain.value = 0.16

    source.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    source.start(0, decoded.offset)
  }

  const handleLakeClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const w = rect.width || 1
    const h = rect.height || 1

    // If user clicked directly on an existing duck, quack + nudge it forward
    const hitDuck = ducksRef.current.find((d) => Math.hypot(x - d.x, y - d.y) <= d.size * 0.48)
    if (hitDuck) {
      playQuack()
      hitDuck.angle += (Math.random() - 0.5) * 0.9
      emitRippleRef.current?.(hitDuck.x / w, 1 - hitDuck.y / h, 0.55)
      return
    }

    // Otherwise spawn a new duck (up to 5 max)
    if (ducksRef.current.length >= MAX_DUCKS) return
    ducksRef.current.push({
      x,
      y,
      angle: Math.random() * Math.PI * 2,
      speed: 34 + Math.random() * 18,
      size: 52 + Math.random() * 10,
      seed: Math.random() * 100,
      bornAt: performance.now(),
      rippleTimer: 0.4,
    })
    playQuack()
    setCount(ducksRef.current.length)
  }

  return (
    <div
      className="duck-lake-overlay"
      onClick={handleLakeClick}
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
            size: 52 + Math.random() * 10,
            seed: Math.random() * 100,
            bornAt: performance.now(),
            rippleTimer: 0.4,
          })
          playQuack()
          setCount(ducksRef.current.length)
        }
      }}
    >
      <canvas ref={canvasRef} className="duck-lake-canvas" />
      <span className={`duck-lake-hint${count > 0 ? ' subtle' : ''}`}>
        {count === 0 ? 'CLICK TO SPAWN DUCK' : `${count} / ${MAX_DUCKS}`}
      </span>
    </div>
  )
}
