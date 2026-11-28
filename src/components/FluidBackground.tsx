import { useEffect, useRef } from 'react'
import { fluidConfig } from '../config/fluidConfig'
import { publishFluidEnergy } from '../hooks/useFluidEnergy'

const MAX_RIPPLES = 10

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uPointer;
  uniform vec2 uVelocity;
  uniform float uFlowSpeed;
  uniform float uDistortion;
  uniform float uGrain;
  uniform float uVignette;
  uniform float uSwirl;
  uniform float uContrast;
  uniform float uRippleStrength;
  uniform float uRippleDuration;

  uniform vec3 uCrimson;
  uniform vec3 uMaroon;
  uniform vec3 uNearBlack;
  uniform vec3 uGold;
  uniform vec3 uCream;

  uniform vec2 uRipplePos[${MAX_RIPPLES}];
  uniform float uRippleTime[${MAX_RIPPLES}];
  uniform float uRippleAmp[${MAX_RIPPLES}];

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // 4-octave fractal Brownian motion
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.1;

    // Smooth pointer velocity push & liquid swirl
    vec2 ptr = (uPointer - 0.5) * vec2(aspect, 1.0) * 2.1;
    vec2 toPtr = p - ptr;
    float ptrDist = length(toPtr);
    float influence = exp(-ptrDist * ptrDist * 2.6);
    vec2 perp = vec2(-toPtr.y, toPtr.x);
    float speed = length(uVelocity);
    p -= uVelocity * influence * uSwirl * 2.4;
    p += perp * influence * min(speed, 0.08) * uSwirl * 6.5;

    // Up to 10 interfering ripples with expanding ring refraction
    vec2 rippleOffset = vec2(0.0);
    float rippleShimmer = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      float age = uTime - uRippleTime[i];
      if (age > 0.0 && age < uRippleDuration && uRippleAmp[i] > 0.001) {
        vec2 rp = (uRipplePos[i] - 0.5) * vec2(aspect, 1.0) * 2.1;
        vec2 diff = p - rp;
        float d = length(diff) + 0.0001;
        float radius = age * 0.72;
        float ring = exp(-pow((d - radius) * 7.5, 2.0));
        float wave = sin((d - radius) * 26.0);
        float decay = pow(1.0 - age / uRippleDuration, 1.8);
        float strength = ring * decay * uRippleStrength * uRippleAmp[i];
        rippleOffset += (diff / d) * wave * strength;
        rippleShimmer += ring * decay * uRippleAmp[i];
      }
    }
    p += rippleOffset * 2.5;

    float t = uTime * uFlowSpeed;

    // 3-stage domain-warped FBM (ink / silk in water)
    vec2 q = vec2(
      fbm(p + vec2(0.0, t * 0.85)),
      fbm(p + vec2(5.2, -t * 0.7))
    );
    vec2 r = vec2(
      fbm(p + uDistortion * q + vec2(1.7, 9.2) + 0.35 * t),
      fbm(p + uDistortion * q + vec2(8.3, 2.8) - 0.28 * t)
    );
    float f = fbm(p + uDistortion * r + vec2(t * 0.2, -t * 0.15));

    // Calm base mix: near-black -> dark maroon -> deep crimson
    vec3 col = mix(uNearBlack, uMaroon, smoothstep(0.18, 0.62, f));
    col = mix(col, uCrimson, smoothstep(0.45, 0.9, length(r) * 0.82));

    // Thin glowing antique-gold veins & highlights only
    float ridge = 1.0 - abs(r.x - r.y) * 2.2;
    float veins = pow(clamp(ridge, 0.0, 1.0), 3.6) * smoothstep(0.5, 0.85, f);
    col = mix(col, uGold, veins * 0.58 + rippleShimmer * 0.14);

    // Brightest spots only: soft cream
    float crest = smoothstep(0.76, 0.97, veins + f * 0.24);
    col = mix(col, uCream, crest * 0.26);

    // Low, calm contrast for readable foreground text
    col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 0.92);
    col = (col - 0.5) * uContrast + 0.5;
    col = clamp(col, 0.0, 1.0);

    // Soft vintage print vignette
    float distCenter = length(uv - 0.5);
    float vig = smoothstep(0.92, 0.22, distCenter * (1.0 + uVignette * 0.65));
    col *= mix(1.0 - uVignette, 1.0, vig);

    // Subtle animated film grain (8–12%)
    float g = (hash(uv * uResolution + fract(uTime * 17.3) * 100.0) - 0.5) * uGrain;
    col = clamp(col + g, 0.0, 1.0);

    gl_FragColor = vec4(col, 1.0);
  }
`

interface FluidBackgroundProps {
  /** When true, renders inside its parent container instead of fixed full-screen background */
  contained?: boolean
  /** Optional callback receiving a function to spawn a UV ripple (u, v in 0..1) */
  onRippleReady?: (spawn: (u: number, v: number, strength?: number) => void) => void
}

export function FluidBackground({ contained = false, onRippleReady }: FluidBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onRippleReadyRef = useRef(onRippleReady)
  useEffect(() => {
    onRippleReadyRef.current = onRippleReady
  }, [onRippleReady])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let disposed = false
    let cleanupThree: (() => void) | null = null

    const initThree = async () => {
      const THREE = await import('three')
      if (disposed) return

      const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    })

    const ripplePos = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector2(-10, -10))
    const rippleTime = new Float32Array(MAX_RIPPLES).fill(-100)
    const rippleAmp = new Float32Array(MAX_RIPPLES).fill(0)
    let rippleCursor = 0

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reducedMotion = motionQuery.matches

    const uniforms = {
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
      uVelocity: { value: new THREE.Vector2(0, 0) },
      uFlowSpeed: { value: reducedMotion ? fluidConfig.flowSpeed * 0.2 : fluidConfig.flowSpeed },
      uDistortion: { value: fluidConfig.distortionAmount },
      uGrain: { value: fluidConfig.grainAmount },
      uVignette: { value: fluidConfig.vignetteStrength },
      uSwirl: { value: fluidConfig.pointerSwirl },
      uContrast: { value: fluidConfig.contrast },
      uRippleStrength: { value: fluidConfig.rippleStrength },
      uRippleDuration: { value: fluidConfig.rippleDuration },
      uCrimson: { value: new THREE.Color(fluidConfig.palette.crimson) },
      uMaroon: { value: new THREE.Color(fluidConfig.palette.maroon) },
      uNearBlack: { value: new THREE.Color(fluidConfig.palette.nearBlack) },
      uGold: { value: new THREE.Color(fluidConfig.palette.gold) },
      uCream: { value: new THREE.Color(fluidConfig.palette.cream) },
      uRipplePos: { value: ripplePos },
      uRippleTime: { value: rippleTime },
      uRippleAmp: { value: rippleAmp },
    }

    const geometry = new THREE.PlaneGeometry(2, 2)
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
    })
    const quad = new THREE.Mesh(geometry, material)
    scene.add(quad)

    let resScale = 1
    const applySize = () => {
      const parent = contained ? canvas.parentElement : null
      const w = parent ? parent.clientWidth : window.innerWidth
      const h = parent ? parent.clientHeight : window.innerHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * resScale
      renderer.setPixelRatio(dpr)
      renderer.setSize(Math.max(1, w), Math.max(1, h), false)
      uniforms.uResolution.value.set(
        Math.max(1, Math.round(w * dpr)),
        Math.max(1, Math.round(h * dpr)),
      )
    }
    applySize()

    // Pointer & touch tracking on window so foreground content stays clickable
    const targetPtr = { x: 0.5, y: 0.5 }
    const smoothPtr = { x: 0.5, y: 0.5 }
    const velocity = { x: 0, y: 0 }
    let elapsed = 0

    const mapClientToUv = (clientX: number, clientY: number) => {
      if (contained) {
        const rect = canvas.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          return {
            x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
            y: Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height)),
          }
        }
      }
      return {
        x: clientX / Math.max(window.innerWidth, 1),
        y: 1 - clientY / Math.max(window.innerHeight, 1),
      }
    }

    const spawnUvRipple = (u: number, v: number, strength = 1) => {
      if (reducedMotion) return
      ripplePos[rippleCursor].set(u, v)
      rippleTime[rippleCursor] = elapsed
      rippleAmp[rippleCursor] = strength
      rippleCursor = (rippleCursor + 1) % MAX_RIPPLES
    }
    onRippleReadyRef.current?.(spawnUvRipple)

    const spawnRipple = (clientX: number, clientY: number, strength = 1) => {
      const { x, y } = mapClientToUv(clientX, clientY)
      spawnUvRipple(x, y, strength)
    }

    const onMouseMove = (e: MouseEvent) => {
      const { x, y } = mapClientToUv(e.clientX, e.clientY)
      targetPtr.x = x
      targetPtr.y = y
    }

    const onMouseDown = (e: MouseEvent) => {
      const { x, y } = mapClientToUv(e.clientX, e.clientY)
      targetPtr.x = x
      targetPtr.y = y
      spawnRipple(e.clientX, e.clientY, 1)
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        const t = e.touches[0]
        const { x, y } = mapClientToUv(t.clientX, t.clientY)
        targetPtr.x = x
        targetPtr.y = y
      }
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i]
        spawnRipple(t.clientX, t.clientY, 1)
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return
      // Support multi-touch by averaging active touch points
      let sx = 0
      let sy = 0
      for (let i = 0; i < e.touches.length; i++) {
        const uv = mapClientToUv(e.touches[i].clientX, e.touches[i].clientY)
        sx += uv.x
        sy += uv.y
      }
      targetPtr.x = sx / e.touches.length
      targetPtr.y = sy / e.touches.length
    }

    const onTouchEnd = () => {
      velocity.x *= 0.6
      velocity.y *= 0.6
    }

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches
      uniforms.uFlowSpeed.value = reducedMotion
        ? fluidConfig.flowSpeed * 0.2
        : fluidConfig.flowSpeed
    }

    let paused = document.hidden
    let inView = !contained
    let lastNow = performance.now()
    let slowFrames = 0
    let fastFrames = 0
    let rafId = 0

    const onVisibility = () => {
      paused = document.hidden
      if (!paused) {
        lastNow = performance.now()
      }
    }

    let observer: IntersectionObserver | null = null
    if (contained) {
      observer = new IntersectionObserver(
        (entries) => {
          inView = entries.some((e) => e.isIntersecting)
          if (inView) lastNow = performance.now()
        },
        { rootMargin: '120px 0px' },
      )
      observer.observe(canvas)
    }

    window.addEventListener('resize', applySize)
    window.addEventListener('mousemove', onMouseMove, { passive: true })
    window.addEventListener('mousedown', onMouseDown, { passive: true })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    motionQuery.addEventListener('change', onMotionChange)

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate)
      if (paused || !inView) return

      const rawDtMs = now - lastNow
      lastNow = now
      const dt = Math.min(rawDtMs / 1000, 0.05)
      elapsed += dt

      // Adaptive resolution scaling to target 60fps on mid-range phones
      if (rawDtMs > 22) {
        slowFrames++
        fastFrames = 0
        if (slowFrames > 20 && resScale > 0.55) {
          resScale = Math.max(0.55, +(resScale - 0.15).toFixed(2))
          slowFrames = 0
          applySize()
        }
      } else if (rawDtMs < 15) {
        fastFrames++
        slowFrames = 0
        if (fastFrames > 90 && resScale < 1) {
          resScale = Math.min(1, +(resScale + 0.15).toFixed(2))
          fastFrames = 0
          applySize()
        }
      }

      // Liquid pointer lerp + velocity
      const prevX = smoothPtr.x
      const prevY = smoothPtr.y
      const lerpAmt = 1 - Math.exp(-8.5 * dt)
      smoothPtr.x += (targetPtr.x - smoothPtr.x) * lerpAmt
      smoothPtr.y += (targetPtr.y - smoothPtr.y) * lerpAmt

      const instVx = smoothPtr.x - prevX
      const instVy = smoothPtr.y - prevY
      velocity.x = velocity.x * 0.88 + instVx * 0.45
      velocity.y = velocity.y * 0.88 + instVy * 0.45

      uniforms.uTime.value = elapsed
      uniforms.uPointer.value.set(smoothPtr.x, smoothPtr.y)
      uniforms.uVelocity.value.set(velocity.x, velocity.y)

      // Compute fluidEnergy (0..1) from pointer speed + active ripples
      if (!contained) {
        const ptrSpeed = Math.hypot(velocity.x, velocity.y) * 28
        let rippleEnergy = 0
        for (let i = 0; i < MAX_RIPPLES; i++) {
          const age = elapsed - rippleTime[i]
          if (age >= 0 && age < fluidConfig.rippleDuration) {
            rippleEnergy += (1 - age / fluidConfig.rippleDuration) * rippleAmp[i] * 0.45
          }
        }
        publishFluidEnergy(Math.min(1, ptrSpeed + rippleEnergy))
      }

      renderer.render(scene, camera)
    }

    rafId = requestAnimationFrame(animate)

      cleanupThree = () => {
        cancelAnimationFrame(rafId)
        observer?.disconnect()
        window.removeEventListener('resize', applySize)
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mousedown', onMouseDown)
        window.removeEventListener('touchstart', onTouchStart)
        window.removeEventListener('touchmove', onTouchMove)
        window.removeEventListener('touchend', onTouchEnd)
        document.removeEventListener('visibilitychange', onVisibility)
        motionQuery.removeEventListener('change', onMotionChange)
        geometry.dispose()
        material.dispose()
        renderer.dispose()
      }
    }

    initThree()

    return () => {
      disposed = true
      cleanupThree?.()
    }
  }, [contained])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={
        contained
          ? {
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              zIndex: 0,
              pointerEvents: 'none',
              display: 'block',
            }
          : {
              position: 'fixed',
              inset: 0,
              width: '100%',
              height: '100%',
              zIndex: -1,
              pointerEvents: 'none',
              display: 'block',
            }
      }
    />
  )
}
