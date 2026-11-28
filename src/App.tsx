import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { PullCord } from './PullCord'
import { Bookshelf } from './Bookshelf'
import { AmbientAudio } from './AmbientAudio'
import { FluidBackground } from './components/FluidBackground'
import { DuckLake } from './components/DuckLake'
import './App.css'

// ========= SETTINGS =========
const LOOKAHEAD = 14 // frames pre-decoded around the current one
// ============================

interface FramesMeta {
  count: number
  ext: string
  pad: number
}

function App() {
  const [loaderDone, setLoaderDone] = useState(false)
  const [copied, setCopied] = useState(false)
  const [cordVisible, setCordVisible] = useState(false)
  const [cordPulled, setCordPulled] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const trackRef = useRef<HTMLElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const hintRef = useRef<HTMLDivElement>(null)
  const pctRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLElement>(null)
  const endLayerRef = useRef<HTMLDivElement>(null)
  const exitLeftRef = useRef<HTMLDivElement>(null)
  const exitRightRef = useRef<HTMLDivElement>(null)
  const arrowWrapRef = useRef<HTMLDivElement>(null)
  const postSpacerRef = useRef<HTMLDivElement>(null)
  const themeTrackRef = useRef<HTMLElement>(null)
  const themeRectRef = useRef<HTMLDivElement>(null)
  const designFluidRef = useRef<HTMLDivElement>(null)
  const designPageRef = useRef<HTMLDivElement>(null)
  const arrowPathRef = useRef<SVGPathElement>(null)
  const arrowHeadRef = useRef<SVGPathElement>(null)
  const lakeRippleRef = useRef<((u: number, v: number, strength?: number) => void) | null>(null)
  const lenisRef = useRef<Lenis | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const cordShownRef = useRef(false)

  useEffect(() => {
    const canvas = canvasRef.current
    const track = trackRef.current
    const textEl = textRef.current
    const hintEl = hintRef.current
    if (!canvas || !track || !textEl || !hintEl) return

    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    gsap.registerPlugin(ScrollTrigger)

    let cancelled = false
    const state = { frame: 0, lightAlpha: 0, bgAlpha: 0 }
    let meta: FramesMeta
    const frames: HTMLImageElement[] = []
    let lightImg: HTMLImageElement | undefined
    let bgColorImg: HTMLImageElement | undefined
    let lastDrawn = ''
    let frameCount = 0

    // ----- smooth scrolling: Lenis is the ONLY smoother (no extra scrub lag on top) -----
    const lenis = new Lenis({ lerp: 0.09, smoothWheel: true })
    lenisRef.current = lenis
    lenis.on('scroll', ScrollTrigger.update)
    const onTick = (t: number) => lenis.raf(t * 1000)
    gsap.ticker.add(onTick)
    gsap.ticker.lagSmoothing(0)

    // ----- keep nearby frames decoded so the browser never stalls mid-scroll -----
    const warmed = new Set<number>()
    function warm(center: number) {
      for (let i = center - 2; i <= center + LOOKAHEAD; i++) {
        if (i < 0 || i >= frameCount || warmed.has(i)) continue
        warmed.add(i)
        frames[i].decode().catch(() => {})
      }
      if (warmed.size > 80) {
        // forget far-away frames so memory stays low
        for (const i of warmed) if (Math.abs(i - center) > 40) warmed.delete(i)
      }
    }

    // ----- "cover" fit anchored left/bottom for sequence frames, or centered for overlay stills -----
    function drawImg(img: HTMLImageElement | undefined, alpha: number, centered = false) {
      if (!ctx || !canvas || !img || !img.complete || !img.naturalWidth) return
      const cw = canvas.width
      const ch = canvas.height
      const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight)
      const w = img.naturalWidth * s
      const h = img.naturalHeight * s
      const x = centered ? (cw - w) / 2 : 0
      const y = centered ? (ch - h) / 2 : ch - h
      ctx.globalAlpha = alpha
      ctx.drawImage(img, x, y, w, h)
    }

    // ----- draw only when state actually changed; blend neighbours + ending background transitions -----
    function render() {
      if (!ctx || frameCount === 0) return
      const f = Math.min(Math.max(state.frame, 0), frameCount - 1)
      const lightAlpha = Math.min(Math.max(state.lightAlpha, 0), 1)
      const bgAlpha = Math.min(Math.max(state.bgAlpha, 0), 1)
      const key = `${Math.round(f * 20)}|${Math.round(lightAlpha * 100)}|${Math.round(bgAlpha * 100)}`
      if (key === lastDrawn) return
      lastDrawn = key

      if (bgAlpha < 0.999) {
        const a = Math.floor(f)
        const b = Math.min(a + 1, frameCount - 1)
        const t = f - a
        ctx.globalAlpha = 1
        drawImg(frames[a], 1)
        if (t > 0.02 && b !== a) drawImg(frames[b], t)
        if (lightAlpha > 0.005) drawImg(lightImg, lightAlpha, true)
        warm(a)
      }

      if (bgAlpha > 0.005) {
        drawImg(bgColorImg, bgAlpha, true)
      }

      const shouldShowCord = bgAlpha >= 0.92
      if (shouldShowCord !== cordShownRef.current) {
        cordShownRef.current = shouldShowCord
        setCordVisible(shouldShowCord)
      }

      ctx.globalAlpha = 1
    }

    // ----- canvas sizing (sharp on retina, capped so phones stay fast) -----
    function resize() {
      if (!canvas) return
      const cap = window.innerWidth < 800 ? 1.5 : 2
      const dpr = Math.min(window.devicePixelRatio || 1, cap)
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      lastDrawn = ''
      render()
    }

    // ----- preload (compressed bytes only; decoding is handled by warm()) -----
    function preload() {
      const mobile = window.innerWidth < 800
      const step = mobile ? 2 : 1 // phones use every 2nd frame (still ~30 fps worth)
      const idx: number[] = []
      for (let i = 1; i <= meta.count; i += step) idx.push(i)
      frameCount = idx.length
      const totalAssets = frameCount + 2

      return new Promise<void>((resolve) => {
        let loaded = 0
        let next = 0
        const done = () => {
          if (cancelled) return
          loaded++
          const p = Math.round((loaded / totalAssets) * 100)
          if (pctRef.current) pctRef.current.textContent = p + '%'
          if (barRef.current) barRef.current.style.width = p + '%'
          if (loaded === totalAssets) resolve()
          else pump()
        }
        function loadOverlay(src: string, assign: (img: HTMLImageElement) => void) {
          const img = new Image()
          img.decoding = 'async'
          img.onload = () => {
            img.decode().catch(() => {})
            done()
          }
          img.onerror = done
          img.src = src
          assign(img)
        }
        function pump() {
          if (cancelled || next >= frameCount) return
          const n = next++
          const img = new Image()
          img.decoding = 'async'
          img.onload = img.onerror = done
          img.src = `/frames/f_${String(idx[n]).padStart(meta.pad, '0')}.${meta.ext}`
          frames[n] = img
        }
        loadOverlay('/light-image.png', (img) => {
          lightImg = img
        })
        loadOverlay('/bgcolor.png', (img) => {
          bgColorImg = img
        })
        for (let k = 0; k < 8; k++) pump() // 8 downloads at a time
      })
    }

    let gsapCtx: gsap.Context | null = null

    function init() {
      if (cancelled) return
      resize()
      window.addEventListener('resize', resize)

      gsapCtx = gsap.context(() => {
        const tl = gsap.timeline({
          scrollTrigger: { trigger: track, start: 'top top', end: 'bottom bottom', scrub: true },
        })

        // 0% -> 70%: frame sequence plays 1:1 with scroll
        tl.to(state, { frame: frameCount - 1, ease: 'none', duration: 70, onUpdate: render }, 0)

        // 0% -> 3%: scroll hint fades out
        tl.to(hintEl, { opacity: 0, ease: 'none', duration: 3 }, 0)

        // 44% -> 60%: intro text fades + slides in from the right
        tl.fromTo(
          textEl,
          { opacity: 0, x: 80 },
          { opacity: 1, x: 0, ease: 'power2.out', duration: 16 },
          44,
        )

        // 72% -> 85%: background turns into light-image.png while intro text starts disappearing
        tl.to(state, { lightAlpha: 1, ease: 'power1.inOut', duration: 13, onUpdate: render }, 72)
        tl.to(textEl, { opacity: 0, x: -30, ease: 'power2.in', duration: 14 }, 72)

        // 85% -> 96%: fades into bgcolor.png leaving a completely blank canvas
        tl.to(state, { bgAlpha: 1, ease: 'power1.inOut', duration: 11, onUpdate: render }, 85)
      })

      setLoaderDone(true)
    }

    fetch('/frames.json')
      .then((r) => {
        if (!r.ok) throw new Error('frames.json missing')
        return r.json()
      })
      .then((m: FramesMeta) => {
        if (cancelled) return
        meta = m
        return preload()
      })
      .then(() => {
        if (!cancelled) init()
      })
      .catch(() => {
        if (!cancelled && pctRef.current) {
          pctRef.current.textContent = 'Run: node convert.js  (frames.json missing)'
        }
      })

    const onCopy = () => {
      const selected = window.getSelection()?.toString().trim()
      if (!selected) return
      setCopied(true)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000)
    }
    document.addEventListener('copy', onCopy)

    return () => {
      cancelled = true
      document.removeEventListener('copy', onCopy)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      window.removeEventListener('resize', resize)
      gsapCtx?.revert()
      gsap.ticker.remove(onTick)
      lenis.destroy()
      lenisRef.current = null
    }
  }, [])

  // Post-pull scroll timeline: only active after the user pulls the cord
  useEffect(() => {
    const spacer = postSpacerRef.current
    const arrowPath = arrowPathRef.current
    const arrowHead = arrowHeadRef.current
    const arrowWrap = arrowWrapRef.current
    const exitLeft = exitLeftRef.current
    const exitRight = exitRightRef.current
    const endLayer = endLayerRef.current
    if (
      !cordPulled ||
      !spacer ||
      !arrowPath ||
      !arrowHead ||
      !arrowWrap ||
      !exitLeft ||
      !exitRight ||
      !endLayer
    ) {
      return
    }

    const ctx = gsap.context(() => {
      const totalLen = arrowPath.getTotalLength()
      arrowPath.style.strokeDasharray = `${totalLen}`
      arrowPath.style.strokeDashoffset = `${totalLen}`
      gsap.set(arrowHead, { opacity: 0 })
      gsap.set(arrowWrap, { opacity: 1 })
      gsap.set([exitLeft, exitRight], { x: 0, opacity: 1 })
      gsap.set(endLayer, { opacity: 1 })

      const postTl = gsap.timeline({
        scrollTrigger: {
          trigger: spacer,
          start: 'top bottom',
          end: 'bottom bottom',
          scrub: true,
        },
      })

      // 0% -> 65%: curvy arrow flows from top-left -> one knot in middle -> bottom-right
      postTl.fromTo(
        arrowPath,
        { strokeDashoffset: totalLen },
        { strokeDashoffset: 0, ease: 'none', duration: 65 },
        0,
      )
      postTl.fromTo(arrowHead, { opacity: 0 }, { opacity: 1, ease: 'none', duration: 8 }, 58)

      // 68% -> 96%: text goes left, shelf goes right, and arrow + stage vanish simultaneously
      postTl.to(exitLeft, { x: -140, opacity: 0, ease: 'power2.in', duration: 28 }, 68)
      postTl.to(exitRight, { x: 140, opacity: 0, ease: 'power2.in', duration: 28 }, 68)
      postTl.to(arrowWrap, { opacity: 0, ease: 'power1.inOut', duration: 28 }, 68)
      postTl.to(endLayer, { opacity: 0, ease: 'power1.inOut', duration: 28 }, 68)

      // Next page theme transition: small rectangle -> vertical pillar -> full #FFF8E7 theme
      const themeTrack = themeTrackRef.current
      const themeRect = themeRectRef.current
      const designPage = designPageRef.current
      if (themeTrack && themeRect && designPage) {
        const themeTl = gsap.timeline({
          scrollTrigger: {
            trigger: themeTrack,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
          },
        })

        // 0% -> 14%: very small rectangle appears
        themeTl.fromTo(
          themeRect,
          { opacity: 0, width: '16px', height: '26px', borderRadius: '2px' },
          { opacity: 1, width: '16px', height: '26px', ease: 'power2.out', duration: 14 },
          0,
        )

        // 14% -> 52%: expands vertically into a full-height pillar
        themeTl.to(
          themeRect,
          { height: '100vh', borderRadius: '0px', ease: 'power2.inOut', duration: 38 },
          14,
        )

        // 52% -> 82%: opens horizontally to fill the screen with #FFF8E7
        themeTl.to(
          themeRect,
          { width: '100vw', ease: 'power2.inOut', duration: 30 },
          52,
        )

        // 78% -> 96%: "How I Design" content + left fluid canvas appear on the new #FFF8E7 theme
        themeTl.fromTo(
          designPage,
          { opacity: 0, yPercent: -50, y: 24 },
          { opacity: 1, yPercent: -50, y: 0, ease: 'power2.out', duration: 18 },
          78,
        )
        if (designFluidRef.current) {
          themeTl.fromTo(
            designFluidRef.current,
            { opacity: 0, yPercent: -50, y: 24 },
            { opacity: 1, yPercent: -50, y: 0, ease: 'power2.out', duration: 18 },
            78,
          )
        }
      }
    })

    ScrollTrigger.refresh()

    return () => {
      ctx.revert()
    }
  }, [cordPulled])

  return (
    <>
      <FluidBackground />
      <div id="loader" className={loaderDone ? 'done' : undefined}>
        <div id="pct" ref={pctRef}>
          0%
        </div>
        <div id="bar">
          <i ref={barRef} />
        </div>
      </div>

      <div className="experience-wrap">
        <div className="stage">
          <canvas id="c" ref={canvasRef} />

          <div className="hint" id="hint" ref={hintRef}>
            SCROLL
          </div>

          <div className="text" id="text" ref={textRef}>
            <h1>Visuruthikkumararayan</h1>
            <p>
              I have a deep passion for learning about complex systems. I always want to know how
              things work beneath the surface, and I strive to optimize them from first principles.
            </p>
            <p>
              I love taking on harder challenges to build a clearer, deeper understanding of the
              system.
            </p>
          </div>

          <div className="stage-end-layer" ref={endLayerRef}>
            <div className={`lamp-glow${cordVisible && cordPulled ? ' on' : ''}`} aria-hidden="true" />

            <div className="exit-left" ref={exitLeftRef}>
              <div
                className={`revealed-panel${cordVisible && cordPulled ? ' show' : ''}`}
                aria-hidden={!(cordVisible && cordPulled)}
              >
                <small>DEEPER PERSPECTIVE</small>
                <h2>First Principles &amp; Systems</h2>
                <p>
                  Every complex system looks opaque from the outside—until you trace its smallest
                  moving parts and see how they constrain and amplify one another.
                </p>
                <p>
                  I break problems down to their fundamental truths, question inherited assumptions,
                  and rebuild from the ground up where performance, clarity, and reliability
                  actually live.
                </p>
                <p>
                  The harder the domain, the more rewarding the map. Each layer understood becomes a
                  sharper lens for the next.
                </p>
              </div>
            </div>

            <PullCord
              visible={cordVisible}
              revealed={cordPulled}
              onPull={() => setCordPulled((prev) => !prev)}
            />

            <div className="exit-right" ref={exitRightRef}>
              <Bookshelf visible={cordVisible && cordPulled} />
            </div>

            <div
              ref={arrowWrapRef}
              className={`curvy-arrow-wrap${cordVisible && cordPulled ? ' show' : ''}`}
              aria-hidden="true"
            >
              <svg className="curvy-arrow-svg" viewBox="0 0 1000 600" preserveAspectRatio="none">
                <path
                  ref={arrowPathRef}
                  className="curvy-arrow-path"
                  d="M 24 38 C 175 72, 320 185, 460 260 C 560 315, 595 190, 500 185 C 405 180, 410 315, 525 340 C 675 372, 825 452, 955 565"
                />
                <path
                  ref={arrowHeadRef}
                  className="curvy-arrow-head"
                  d="M 938 562 L 957 567 L 951 548"
                />
              </svg>
            </div>
          </div>
        </div>

        <section className="track" id="track" ref={trackRef} />
        {cordPulled && <div className="post-pull-spacer" ref={postSpacerRef} />}
      </div>

      {cordPulled && (
        <>
          <section className="theme-transition-track" ref={themeTrackRef}>
            <div className="theme-stage">
              <div className="theme-rect" ref={themeRectRef} aria-hidden="true" />
              <div className="design-fluid-frame" ref={designFluidRef}>
                <FluidBackground
                  contained
                  onRippleReady={(spawn) => {
                    lakeRippleRef.current = spawn
                  }}
                />
                <DuckLake
                  onEmitRipple={(u, v, strength) => lakeRippleRef.current?.(u, v, strength)}
                />
              </div>
              <div className="design-page" ref={designPageRef}>
                <small>HOW I DESIGN</small>
                <h2>Clarity from First Principles</h2>
                <p>
                  Good design is not decoration added at the end—it is the visible shape of a
                  system that has been understood down to its fundamentals.
                </p>
                <p>
                  Every interaction should feel inevitable: minimal friction, deliberate pacing,
                  and a quiet precision where every detail earns its place.
                </p>
              </div>
            </div>
          </section>

          <section className="after" id="more">
            <h2>Beyond the Surface</h2>
            <p>
              More work, experiments, and system breakdowns continue here in the light theme.
            </p>
          </section>
        </>
      )}

      <div className={`copy-toast${copied ? ' show' : ''}`} role="status" aria-live="polite">
        <span aria-hidden="true" />
        COPIED TO CLIPBOARD
      </div>

      <AmbientAudio />
    </>
  )
}

export default App
