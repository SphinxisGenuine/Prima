import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { PullCord } from './components/PullCord'
import { Bookshelf } from './components/Bookshelf'
import { AmbientAudio } from './components/AmbientAudio'
import { FluidBackground } from './components/FluidBackground'
import { DuckLake } from './components/DuckLake'
import { WaxSealNote } from './components/WaxSealNote'
import { MobileNotice } from './components/MobileNotice'
import { useFluidEnergy } from './hooks/useFluidEnergy'
import { useSelectSound } from './hooks/useSelectSound'
import './App.css'

// ========= SETTINGS =========
const LOOKAHEAD = 14 // frames pre-decoded around the current one
const BOOT_FRAMES_DESKTOP = 24 // critical initial frames before revealing stage
const BOOT_FRAMES_MOBILE = 14
// ============================

interface FramesMeta {
  count: number
  ext: string
  pad: number
}

function checkIsPhone(): boolean {
  if (typeof window === 'undefined') return false
  const narrow = window.innerWidth < 768
  const phoneUa = /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  )
  return narrow || (phoneUa && window.innerWidth < 1024)
}

function App() {
  const [isPhone, setIsPhone] = useState(checkIsPhone)
  const [loaderDone, setLoaderDone] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedFromNote, setCopiedFromNote] = useState(false)
  const [cordVisible, setCordVisible] = useState(false)
  const [cordPulled, setCordPulled] = useState(false)
  const fluidEnergy = useFluidEnergy()
  const { play: playLinkSelect } = useSelectSound({
    enabled: !isPhone && cordPulled,
    gain: 0.18,
  })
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
  const finalSectionRef = useRef<HTMLElement>(null)
  const finalInnerRef = useRef<HTMLDivElement>(null)
  const finalRuleRef = useRef<HTMLDivElement>(null)
  const arrowPathRef = useRef<SVGPathElement>(null)
  const arrowHeadRef = useRef<SVGSVGElement>(null)
  const lakeArrowWrapRef = useRef<HTMLDivElement>(null)
  const lakeArrowSvgRef = useRef<SVGSVGElement>(null)
  const lakeArrowPathRef = useRef<SVGPathElement>(null)
  const lakeArrowHeadRef = useRef<SVGSVGElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const lakeRippleRef = useRef<((u: number, v: number, strength?: number) => void) | null>(null)
  const lenisRef = useRef<Lenis | null>(null)
  const scrollVelocityRef = useRef(0)
  const copyTimerRef = useRef<number | null>(null)
  const cordShownRef = useRef(false)
  const cordPulledRef = useRef(false)

  useEffect(() => {
    cordPulledRef.current = cordPulled
  }, [cordPulled])

  useEffect(() => {
    const onResize = () => {
      const next = checkIsPhone()
      setIsPhone(next)
      if (next) {
        setLoaderDone(false)
        cordShownRef.current = false
        setCordVisible(false)
        setCordPulled(false)
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (isPhone) return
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
    let frameIdx: number[] = []
    const frames: (HTMLImageElement | undefined)[] = []
    const frameStarted: boolean[] = []
    const frameReady: boolean[] = []
    let lightImg: HTMLImageElement | undefined
    let bgColorImg: HTMLImageElement | undefined
    let lastDrawn = ''
    let frameCount = 0
    let currentCenter = 0
    let bgCursor = 0
    let bgStarted = false
    const urgentQueue: number[] = []

    // ----- smooth scrolling: Lenis is the ONLY smoother (no extra scrub lag on top) -----
    const lenis = new Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.78 })
    lenisRef.current = lenis
    lenis.on('scroll', (e: { velocity: number; progress: number }) => {
      ScrollTrigger.update()
      scrollVelocityRef.current = e.velocity
      if (threadRef.current) {
        // Before PullCord is pulled, pause thread progress at ~58% until the lamp is lit
        const pct = cordPulledRef.current
          ? Math.min(100, e.progress * 100)
          : Math.min(58, e.progress * 58)
        threadRef.current.style.width = `${pct.toFixed(2)}%`
      }
    })
    const onTick = (t: number) => lenis.raf(t * 1000)
    gsap.ticker.add(onTick)
    gsap.ticker.lagSmoothing(0)

    function loadFrame(n: number, onDone?: () => void) {
      if (cancelled || n < 0 || n >= frameCount || frameStarted[n]) {
        onDone?.()
        return
      }
      frameStarted[n] = true
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        if (cancelled) return
        frameReady[n] = true
        if (Math.abs(n - currentCenter) <= 2) {
          lastDrawn = ''
          render()
        }
        onDone?.()
      }
      img.onerror = () => {
        if (!cancelled) onDone?.()
      }
      img.src = `/frames/f_${String(frameIdx[n]).padStart(meta.pad, '0')}.${meta.ext}`
      frames[n] = img
    }

    function findReadyFrame(target: number): number {
      if (frameReady[target]) return target
      for (let d = 1; d < frameCount; d++) {
        if (target - d >= 0 && frameReady[target - d]) return target - d
        if (target + d < frameCount && frameReady[target + d]) return target + d
      }
      return -1
    }

    // ----- keep nearby frames loaded & decoded so the browser never stalls mid-scroll -----
    const warmed = new Set<number>()
    function warm(center: number) {
      for (let i = center - 2; i <= center + LOOKAHEAD; i++) {
        if (i < 0 || i >= frameCount) continue
        if (!frameStarted[i] && bgStarted) {
          urgentQueue.push(i)
        }
        if (frameReady[i] && !warmed.has(i)) {
          warmed.add(i)
          frames[i]?.decode().catch(() => {})
        }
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
        currentCenter = a
        const readyA = findReadyFrame(a)
        const readyB = frameReady[b] ? b : -1
        ctx.globalAlpha = 1
        if (readyA >= 0) drawImg(frames[readyA], 1)
        if (readyA === a && readyB === b && t > 0.02 && b !== a) drawImg(frames[b], t)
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

    function loadOverlay(src: string, assign: (img: HTMLImageElement) => void, onDone?: () => void) {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        img.decode().catch(() => {})
        if (src === '/light-image.png' && state.lightAlpha > 0.005) {
          lastDrawn = ''
          render()
        }
        onDone?.()
      }
      img.onerror = () => onDone?.()
      img.src = src
      assign(img)
    }

    // ----- Phase 1: fast critical boot (first ~24 frames + bgcolor.png) -----
    function preloadBoot() {
      const mobile = window.innerWidth < 800
      const step = mobile ? 2 : 1 // phones use every 2nd frame (still ~30 fps worth)
      frameIdx = []
      for (let i = 1; i <= meta.count; i += step) frameIdx.push(i)
      frameCount = frameIdx.length
      frames.length = frameCount
      frameStarted.length = frameCount
      frameStarted.fill(false)
      frameReady.length = frameCount
      frameReady.fill(false)

      const bootCount = Math.min(frameCount, mobile ? BOOT_FRAMES_MOBILE : BOOT_FRAMES_DESKTOP)
      const totalAssets = bootCount + 1
      bgCursor = bootCount

      return new Promise<void>((resolve) => {
        let loaded = 0
        let next = 0
        const finish = () => {
          const hero = frames[0]
          if (hero) {
            hero.decode().catch(() => {}).finally(() => {
              if (!cancelled) resolve()
            })
          } else {
            resolve()
          }
        }
        const done = () => {
          if (cancelled) return
          loaded++
          const p = Math.round((loaded / totalAssets) * 100)
          if (pctRef.current) pctRef.current.textContent = p + '%'
          if (barRef.current) barRef.current.style.width = p + '%'
          if (loaded === totalAssets) finish()
          else pump()
        }
        function pump() {
          if (cancelled || next >= bootCount) return
          const n = next++
          loadFrame(n, done)
        }
        loadOverlay('/bgcolor.png', (img) => {
          bgColorImg = img
        }, done)
        for (let k = 0; k < 8; k++) pump()
      })
    }

    // ----- Phase 2: stream remaining frames + heavy light-image.png in background -----
    function startBackgroundPreload() {
      bgStarted = true
      loadOverlay('/light-image.png', (img) => {
        lightImg = img
      })
      const pumpBg = () => {
        if (cancelled) return
        while (urgentQueue.length > 0) {
          const u = urgentQueue.shift()!
          if (!frameStarted[u]) {
            loadFrame(u, pumpBg)
            return
          }
        }
        while (bgCursor < frameCount && frameStarted[bgCursor]) {
          bgCursor++
        }
        if (bgCursor < frameCount) {
          const n = bgCursor++
          loadFrame(n, pumpBg)
        }
      }
      for (let k = 0; k < 10; k++) pumpBg()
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
      startBackgroundPreload()
    }

    fetch('/frames.json')
      .then((r) => {
        if (!r.ok) throw new Error('frames.json missing')
        return r.json()
      })
      .then((m: FramesMeta) => {
        if (cancelled) return
        meta = m
        return preloadBoot()
      })
      .then(() => {
        if (!cancelled) init()
      })
      .catch(() => {
        if (!cancelled && pctRef.current) {
          pctRef.current.textContent = 'Run: node convert.js  (frames.json missing)'
        }
      })

    const onCopy = (e: ClipboardEvent) => {
      const sel = window.getSelection()
      const selected = sel?.toString().trim()
      if (!selected) return
      const anchor = sel?.anchorNode
      const targetEl =
        (anchor instanceof Element ? anchor : anchor?.parentElement) ??
        (e.target instanceof Element ? e.target : null)
      setCopiedFromNote(Boolean(targetEl?.closest('.sealed-note-panel')))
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
  }, [isPhone])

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

    let onLakeResize: (() => void) | null = null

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

      // Subtle entrance transition into the final concluding page
      const finalSection = finalSectionRef.current
      const finalInner = finalInnerRef.current
      if (finalSection && finalInner) {
        gsap.fromTo(
          finalInner,
          { opacity: 0, y: 26 },
          {
            opacity: 1,
            y: 0,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: finalSection,
              start: 'top 78%',
              end: 'top 32%',
              scrub: true,
            },
          },
        )
      }

      // Subtle maroon arrow growing on scroll from Duck Lake section (top-left) right to TO CONCLUDE
      const lakeArrowWrap = lakeArrowWrapRef.current
      const lakeArrowSvg = lakeArrowSvgRef.current
      const lakeArrowPath = lakeArrowPathRef.current
      const lakeArrowHead = lakeArrowHeadRef.current
      const finalRule = finalRuleRef.current

      if (finalSection && finalRule && lakeArrowWrap && lakeArrowSvg && lakeArrowPath && lakeArrowHead) {
        const arrowDraw = { p: 0 }
        let lakeLen = 1

        const updateLakeArrowGeometry = () => {
          const w = finalSection.clientWidth || window.innerWidth
          const vh = window.innerHeight || 800
          const topOffsetPx = Math.round(0.94 * vh)

          let ruleX = 0
          let ruleY = 0
          let cur: HTMLElement | null = finalRule
          while (cur && cur !== finalSection) {
            ruleX += cur.offsetLeft
            ruleY += cur.offsetTop
            cur = cur.offsetParent as HTMLElement | null
          }

          const endX = ruleX + 24
          const endY = topOffsetPx + ruleY - 6
          const h = Math.ceil(endY + 20)

          lakeArrowWrap.style.top = `-${topOffsetPx}px`
          lakeArrowWrap.style.height = `${h}px`
          lakeArrowSvg.setAttribute('viewBox', `0 0 ${w} ${h}`)

          let d: string
          if (w > 800) {
            const sx = w * 0.036
            const sy = vh * 0.025
            const cx = w * 0.475
            d = [
              `M ${sx.toFixed(1)} ${sy.toFixed(1)}`,
              `C ${(w * 0.15).toFixed(1)} ${(vh * 0.015).toFixed(1)}, ${(w * 0.35).toFixed(1)} ${(vh * 0.035).toFixed(1)}, ${cx.toFixed(1)} ${(vh * 0.16).toFixed(1)}`,
              `C ${(cx + w * 0.045).toFixed(1)} ${(vh * 0.23).toFixed(1)}, ${(cx + w * 0.02).toFixed(1)} ${(vh * 0.36).toFixed(1)}, ${(cx - w * 0.005).toFixed(1)} ${(vh * 0.43).toFixed(1)}`,
              `C ${(cx - w * 0.03).toFixed(1)} ${(vh * 0.50).toFixed(1)}, ${(cx + w * 0.04).toFixed(1)} ${(vh * 0.53).toFixed(1)}, ${(cx + w * 0.015).toFixed(1)} ${(vh * 0.45).toFixed(1)}`,
              `C ${(cx - w * 0.01).toFixed(1)} ${(vh * 0.38).toFixed(1)}, ${(cx - w * 0.04).toFixed(1)} ${(vh * 0.48).toFixed(1)}, ${cx.toFixed(1)} ${(vh * 0.61).toFixed(1)}`,
              `C ${(cx + w * 0.025).toFixed(1)} ${(vh * 0.78).toFixed(1)}, ${endX.toFixed(1)} ${(endY - 85).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
            ].join(' ')
          } else {
            const sx = w * 0.05
            const sy = vh * 0.02
            d = [
              `M ${sx.toFixed(1)} ${sy.toFixed(1)}`,
              `C ${(w * 0.18).toFixed(1)} ${(vh * 0.02).toFixed(1)}, ${(w * 0.28).toFixed(1)} ${(vh * 0.25).toFixed(1)}, ${(w * 0.18).toFixed(1)} ${(vh * 0.52).toFixed(1)}`,
              `C ${(w * 0.12).toFixed(1)} ${(vh * 0.70).toFixed(1)}, ${endX.toFixed(1)} ${(endY - 70).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
            ].join(' ')
          }

          lakeArrowPath.setAttribute('d', d)
          lakeLen = lakeArrowPath.getTotalLength()
          lakeArrowPath.style.strokeDasharray = `${lakeLen}`
          lakeArrowPath.style.strokeDashoffset = `${(lakeLen * (1 - arrowDraw.p)).toFixed(2)}`
          lakeArrowHead.style.left = `${endX.toFixed(1)}px`
          lakeArrowHead.style.top = `${endY.toFixed(1)}px`
        }

        updateLakeArrowGeometry()
        gsap.set(lakeArrowHead, { opacity: 0 })

        const lakeArrowTl = gsap.timeline({
          scrollTrigger: {
            trigger: finalSection,
            start: 'top 108%',
            end: 'top 60%',
            scrub: true,
          },
        })
        lakeArrowTl.to(
          arrowDraw,
          {
            p: 1,
            ease: 'power1.out',
            duration: 86,
            onUpdate: () => {
              lakeArrowPath.style.strokeDashoffset = `${(lakeLen * (1 - arrowDraw.p)).toFixed(2)}`
            },
          },
          0,
        )
        lakeArrowTl.fromTo(
          lakeArrowHead,
          { opacity: 0 },
          { opacity: 1, ease: 'none', duration: 14 },
          86,
        )

        onLakeResize = updateLakeArrowGeometry
        window.addEventListener('resize', onLakeResize)
      }
    })

    ScrollTrigger.refresh()

    return () => {
      if (onLakeResize) window.removeEventListener('resize', onLakeResize)
      ctx.revert()
    }
  }, [cordPulled])

  // Subtle damped mouse parallax (±5px opposite to cursor) on revealed panel & bookshelf
  useEffect(() => {
    const endLayer = endLayerRef.current
    if (!cordVisible || !cordPulled || !endLayer) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let targetX = 0
    let targetY = 0
    let curX = 0
    let curY = 0
    let rafId = 0

    const onMove = (e: MouseEvent) => {
      targetX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * -10
      targetY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * -10
    }

    const tick = () => {
      rafId = requestAnimationFrame(tick)
      curX += (targetX - curX) * 0.08
      curY += (targetY - curY) * 0.08
      endLayer.style.setProperty('--px', `${curX.toFixed(2)}px`)
      endLayer.style.setProperty('--py', `${curY.toFixed(2)}px`)
    }

    window.addEventListener('mousemove', onMove, { passive: true })
    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', onMove)
      endLayer.style.removeProperty('--px')
      endLayer.style.removeProperty('--py')
    }
  }, [cordVisible, cordPulled])

  if (isPhone) {
    return <MobileNotice />
  }

  return (
    <>
      {loaderDone && <FluidBackground />}
      <div
        ref={threadRef}
        className={`scroll-thread${cordVisible && !cordPulled ? ' gated' : ''}`}
        aria-hidden="true"
      />
      <div id="loader" className={loaderDone ? 'done' : undefined}>
        <div className="loader-monogram" aria-hidden="true">
          V
        </div>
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
            <small>I &middot; SYSTEMS &amp; CRAFT</small>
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

          <div
            className="stage-end-layer"
            ref={endLayerRef}
            style={{ '--fluid-energy': fluidEnergy.toFixed(3) } as React.CSSProperties}
          >
            <div
              className={`lamp-glow${cordVisible && cordPulled ? ' on' : ''}`}
              style={
                cordVisible && cordPulled
                  ? { opacity: Math.min(1, 0.85 + fluidEnergy * 0.35) }
                  : undefined
              }
              aria-hidden="true"
            >
              <span className="dust-mote m1" />
              <span className="dust-mote m2" />
              <span className="dust-mote m3" />
              <span className="dust-mote m4" />
              <span className="dust-mote m5" />
              <span className="dust-mote m6" />
            </div>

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
              scrollVelocityRef={scrollVelocityRef}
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
                  vectorEffect="non-scaling-stroke"
                  d="M 24 38 C 175 72, 320 185, 460 260 C 560 315, 595 190, 500 185 C 405 180, 410 315, 520 345 C 585 365, 560 555, 740 568 C 845 575, 915 570, 965 568"
                />
              </svg>
              <svg
                ref={arrowHeadRef}
                className="curvy-arrow-head-svg"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path className="curvy-arrow-head" d="M 6 5 L 18 12 L 6 19" />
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
              <div className="design-passe-partout" ref={designFluidRef}>
                <span className="mat-corner tl" aria-hidden="true" />
                <span className="mat-corner tr" aria-hidden="true" />
                <span className="mat-corner bl" aria-hidden="true" />
                <span className="mat-corner br" aria-hidden="true" />
                <div className="design-fluid-frame">
                  <FluidBackground
                    contained
                    onRippleReady={(spawn) => {
                      lakeRippleRef.current = spawn
                    }}
                  />
                  <DuckLake
                    onEmitRipple={(u, v, strength) => lakeRippleRef.current?.(u, v, strength)}
                    scrollVelocityRef={scrollVelocityRef}
                  />
                </div>
                <div className="mat-caption">FIG. 01 &mdash; STILLWATER STUDY &middot; CLICK TO STIR</div>
              </div>
              <div className="design-page" ref={designPageRef}>
                <small>HOW I DESIGN</small>
                <h2>Design as a Language</h2>
                <p>
                  When I think of design, I don&rsquo;t see it as something made merely to please
                  the eye&mdash;it is visual storytelling. Every placement should carry meaning and
                  communicate something intentional, so the core message of the product is
                  understood clearly.
                </p>
                <p>
                  Design is a language. It expresses our motto and our philosophy&mdash;every
                  button, every hero section, and every detail on the page should be placed with
                  purpose.
                </p>
              </div>
            </div>
          </section>

          <section className="after" id="more" ref={finalSectionRef}>
            <div className="lake-arrow-wrap" ref={lakeArrowWrapRef} aria-hidden="true">
              <svg className="lake-arrow-svg" ref={lakeArrowSvgRef}>
                <path ref={lakeArrowPathRef} className="lake-arrow-path" />
              </svg>
              <svg
                ref={lakeArrowHeadRef}
                className="lake-arrow-head-svg"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path className="lake-arrow-head" d="M 4 5 L 8 11 L 12 5" />
              </svg>
            </div>
            <div className="final-inner" ref={finalInnerRef}>
              <div className="final-hero-row">
                <div className="final-hero-copy">
                  <div className="final-rule" ref={finalRuleRef} aria-hidden="true" />
                  <small>TO CONCLUDE</small>
                  <h2>Still Learning, Always Scaling</h2>
                  <p>
                    At the core of everything I do, I love systems&mdash;I love scaling them,
                    tracing how they behave under pressure, and identifying the bottlenecks that
                    hold them back.
                  </p>
                  <p>
                    I&rsquo;m still learning and growing every day, actively seeking out harder
                    problems to tackle so I can become stronger. More than anything, I want to be in
                    a place where I can genuinely make a difference&mdash;and learn deeply by facing
                    real people and real customers.
                  </p>
                </div>

                <WaxSealNote />
              </div>

              {/* Put your resume image in public/resume.png */}
              <div className="final-links">
                <a
                  className="final-link-card"
                  href="https://x.com/SphinxisGenuine"
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={() => playLinkSelect(0)}
                  onFocus={() => playLinkSelect(0)}
                >
                  <div className="final-link-top">
                    <span className="final-link-num" aria-hidden="true">
                      01
                    </span>
                    <span className="final-link-label">01 &middot; JOURNAL</span>
                    <strong className="final-link-title">
                      <span className="final-link-title-text">Twitter / X</span>
                    </strong>
                    <span className="final-link-desc">
                      My everyday journey and the things I&rsquo;ve learned along the way.
                    </span>
                  </div>
                  <span className="final-link-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </a>

                <a
                  className="final-link-card"
                  href="https://github.com/SphinxisGenuine/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={() => playLinkSelect(1)}
                  onFocus={() => playLinkSelect(1)}
                >
                  <div className="final-link-top">
                    <span className="final-link-num" aria-hidden="true">
                      02
                    </span>
                    <span className="final-link-label">02 &middot; CODE</span>
                    <strong className="final-link-title">
                      <span className="final-link-title-text">GitHub</span>
                    </strong>
                    <span className="final-link-desc">
                      Systems, experiments, and code I&rsquo;ve built.
                    </span>
                  </div>
                  <span className="final-link-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </a>

                <a
                  className="final-link-card"
                  href="/resume.png"
                  target="_blank"
                  rel="noopener noreferrer"
                  onMouseEnter={() => playLinkSelect(2)}
                  onFocus={() => playLinkSelect(2)}
                >
                  <div className="final-link-top">
                    <span className="final-link-num" aria-hidden="true">
                      03
                    </span>
                    <span className="final-link-label">03 &middot; PROFILE</span>
                    <strong className="final-link-title">
                      <span className="final-link-title-text">Resume</span>
                    </strong>
                    <span className="final-link-desc">
                      Background, experience, and skills at a glance.
                    </span>
                  </div>
                  <span className="final-link-arrow" aria-hidden="true">
                    &rarr;
                  </span>
                </a>
              </div>

              <div className="final-signoff">VISURUTHIKKUMARARAYAN</div>
            </div>
          </section>
        </>
      )}

      <div
        className={`copy-toast${copied ? ' show' : ''}${copiedFromNote ? ' from-note' : ''}`}
        role="status"
        aria-live="polite"
      >
        <span aria-hidden="true" />
        {copiedFromNote ? 'COPIED FROM THE NOTE' : 'COPIED TO CLIPBOARD'}
      </div>

      <AmbientAudio />
    </>
  )
}

export default App
