import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * ============================================================================
 * REPLACEABLE NOTE CONTENT — edit the lines below with your own story.
 * ============================================================================
 */
const NOTE_TEXT: string[] = [
  'I wanted to make something where every small detail is cared for—I thought about every text I kept, every font I chose, the layout, the transitions, which colour goes where, and which object belongs where. Every frame is crafted by hand.',
  'I wanted every scroll and pause to feel deliberate—never rushed, never loud. AI should be used to execute, not to think for us.',
  'Each section is shaped around one idea: systems should reveal themselves layer by layer, rewarding curiosity without demanding attention. Nothing here is accidental—everything here is a thought I wanted to express. Thank you for taking the time to explore it.',
]

/**
 * Configuration for the 3D Wax Seal & Note Reveal.
 */
const SEAL_CONFIG = {
  initial: 'A',
  colors: {
    cream: '#FFF6E3',
    waxBase: '#5A0F1E',
    waxCrevice: '#3B0A14',
    waxWarm: '#7A162B',
    gold: '#A67C2E',
  },
  canvasSize: 280,
  sealDiameterPx: 240,
  crackDurationSec: 1.2,
  unfoldDurationMs: 900,
  shardCount: 8,
  crumbCount: 18,
}

type SealPhase = 'sealed' | 'cracking' | 'shattering' | 'open' | 'refolding'

// Simple 2D value noise for organic wax rim vertex displacement
function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function organicNoise(x: number, y: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

// Create embossed height/bump canvas texture with a thin ring and center initial
function createEmbossedTexture(): HTMLCanvasElement {
  const size = 512
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return c

  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, size, size)

  const cx = size / 2
  const cy = size / 2

  // Thin embossed ring
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.25, 0, Math.PI * 2)
  ctx.stroke()

  // Inner hairline ring
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.215, 0, Math.PI * 2)
  ctx.stroke()

  // Center initial stamp
  ctx.fillStyle = '#ffffff'
  ctx.font = '600 170px Georgia, "Times New Roman", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(SEAL_CONFIG.initial, cx, cy + 8)

  return c
}

// Precompute 2-octave Voronoi crack distance texture once on CPU so the GPU fragment shader
// needs only a single texture2D() fetch instead of 36 loop iterations per pixel.
function createCrackTexture(): HTMLCanvasElement {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return c

  const img = ctx.createImageData(size, size)
  const data = img.data

  // Precompute cell feature offsets in a small hash table (no trig inside pixel loop)
  const TABLE_W = 24
  const ox = new Float32Array(TABLE_W * TABLE_W)
  const oy = new Float32Array(TABLE_W * TABLE_W)
  for (let cy = 0; cy < TABLE_W; cy++) {
    for (let cx = 0; cx < TABLE_W; cx++) {
      const idx = cy * TABLE_W + cx
      ox[idx] = hash2(cx, cy)
      oy[idx] = hash2(cx + 17.3, cy + 9.1)
    }
  }

  const voronoiEdge = (px: number, py: number): number => {
    const nx = Math.floor(px)
    const ny = Math.floor(py)
    const fx = px - nx
    const fy = py - ny

    let md = 8.0
    let mrx = 0
    let mry = 0
    let mgx = 0
    let mgy = 0

    for (let j = -1; j <= 1; j++) {
      const gy = (((ny + j) % TABLE_W) + TABLE_W) % TABLE_W
      for (let i = -1; i <= 1; i++) {
        const gx = (((nx + i) % TABLE_W) + TABLE_W) % TABLE_W
        const idx = gy * TABLE_W + gx
        const rx = i + ox[idx] - fx
        const ry = j + oy[idx] - fy
        const d = rx * rx + ry * ry
        if (d < md) {
          md = d
          mrx = rx
          mry = ry
          mgx = i
          mgy = j
        }
      }
    }

    md = 8.0
    for (let j = -1; j <= 1; j++) {
      const gy = (((ny + mgy + j) % TABLE_W) + TABLE_W) % TABLE_W
      for (let i = -1; i <= 1; i++) {
        const gx = (((nx + mgx + i) % TABLE_W) + TABLE_W) % TABLE_W
        const idx = gy * TABLE_W + gx
        const rx = mgx + i + ox[idx] - fx
        const ry = mgy + j + oy[idx] - fy
        const dx = rx - mrx
        const dy = ry - mry
        const lenSq = dx * dx + dy * dy
        if (lenSq > 0.00001) {
          const invLen = 1 / Math.sqrt(lenSq)
          const dist = 0.5 * ((mrx + rx) * dx + (mry + ry) * dy) * invLen
          if (dist < md) md = dist
        }
      }
    }
    return md
  }

  for (let y = 0; y < size; y++) {
    // Flip Y to match Three.js CanvasTexture (flipY = true)
    const v = 1 - y / (size - 1)
    const ly = (v - 0.5) / 0.45
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1)
      const lx = (u - 0.5) / 0.45
      const vEdge = voronoiEdge(lx * 4.4 + 3.1, ly * 4.4 + 1.7)
      const branch = voronoiEdge(lx * 9.5 + 8.2, ly * 9.5 + 4.4)
      const edgeDist = Math.min(vEdge, branch * 1.45)
      const encoded = Math.max(0, Math.min(255, Math.round((edgeDist / 0.25) * 255)))
      const p = (y * size + x) * 4
      data[p] = encoded
      data[p + 1] = encoded
      data[p + 2] = encoded
      data[p + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  return c
}

// Soft synthesized crack fallback if /crack sound.mp3 has not decoded yet
function playFallbackCrack(ctx: AudioContext) {
  const dur = 0.22
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const env = Math.pow(1 - i / data.length, 3.2)
    data[i] = (Math.random() * 2 - 1) * env
  }
  const src = ctx.createBufferSource()
  src.buffer = buf
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 950
  filter.Q.value = 1.4
  const gain = ctx.createGain()
  gain.gain.value = 0.055
  src.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  src.start()
}

// ============================================================================
// CUSTOM GLSL SHADERS
// ============================================================================
const WAX_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`

const WAX_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  uniform float uTime;
  uniform float uHover;
  uniform float uCrack;
  uniform float uAlpha;
  uniform float uMelt;
  uniform vec2 uPointer;
  uniform vec2 uClickPos;
  uniform sampler2D uStampMap;
  uniform sampler2D uCrackMap;
  uniform vec3 uWaxBase;
  uniform vec3 uWaxCrevice;
  uniform vec3 uWaxWarm;
  uniform vec3 uGold;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    // Map local XY (-1..1) into stamp UV (0..1)
    vec2 stampUv = vLocalPos.xy * 0.48 + 0.5;
    float stampH = texture2D(uStampMap, clamp(stampUv, 0.0, 1.0)).r;

    // Sample neighbours for embossed normal perturbation
    float eps = 0.006;
    float hx = texture2D(uStampMap, clamp(stampUv + vec2(eps, 0.0), 0.0, 1.0)).r;
    float hy = texture2D(uStampMap, clamp(stampUv + vec2(0.0, eps), 0.0, 1.0)).r;
    vec3 bumpN = normalize(vec3((stampH - hx) * 2.4, (stampH - hy) * 2.4, 1.0));

    // Fine wax grain noise
    float surfNoise = noise(vLocalPos.xy * 18.0) * 0.5 + noise(vLocalPos.xy * 42.0) * 0.25;
    vec3 N = normalize(vNormal + vec3(bumpN.xy * 0.45, 0.0) + (surfNoise - 0.35) * 0.08);
    vec3 V = normalize(vViewPos);

    // Key light (follows pointer slightly) + faint rim light
    vec3 keyDir = normalize(vec3(0.45 + (uPointer.x - 0.5) * 0.5, 0.65 + (uPointer.y - 0.5) * 0.5, 0.85));
    vec3 rimDir = normalize(vec3(-0.7, -0.35, 0.45));

    float diff = max(dot(N, keyDir), 0.0);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);

    // Clearcoat glossy specular + subtle idle shift
    vec3 H = normalize(keyDir + V);
    float specShift = sin(uTime * 0.8) * 0.04;
    float clearcoat = pow(max(dot(N, H) + specShift, 0.0), 42.0);
    float softSpec = pow(max(dot(N, H), 0.0), 10.0);

    // Base maroon -> warmer maroon on hover, darker in crevices & stamped edges
    vec3 baseCol = mix(uWaxBase, uWaxWarm, uHover * 0.55);
    float rDist = length(vLocalPos.xy);
    float crevice = smoothstep(0.66, 0.74, rDist) * (1.0 - smoothstep(0.74, 0.88, rDist));
    baseCol = mix(baseCol, uWaxCrevice, crevice * 0.65 + stampH * 0.22);

    // Subsurface warm edge tint
    vec3 sss = uWaxWarm * rim * 0.42;

    // Subtle gold dust shimmer inside embossed mark
    float shimmer = 0.55 + 0.45 * noise(vLocalPos.xy * 26.0 + uTime * 0.25);
    vec3 goldDust = uGold * stampH * shimmer * 0.62;

    // Procedural reflection environment tint
    vec3 col = baseCol * (0.42 + 0.62 * diff) + sss + goldDust;
    col += vec3(0.96, 0.88, 0.78) * (clearcoat * 0.36 + softSpec * 0.12);
    col += uWaxWarm * max(dot(N, rimDir), 0.0) * 0.22;

    // Warm melt glow when resetting
    col += uGold * uMelt * 0.28;

    // Precomputed Voronoi fracture cracks growing outward from click point
    if (uCrack > 0.001) {
      float clickDist = length(vLocalPos.xy - uClickPos);
      float growRadius = uCrack * 2.4;
      float inZone = smoothstep(growRadius + 0.12, growRadius - 0.18, clickDist);

      vec2 crackUv = clamp(vLocalPos.xy * 0.45 + 0.5, 0.0, 1.0);
      float edgeDist = texture2D(uCrackMap, crackUv).r * 0.25;
      float crackLine = 1.0 - smoothstep(0.012, 0.048, edgeDist);
      float crackMask = crackLine * inZone * smoothstep(0.0, 0.18, uCrack);

      col = mix(col, vec3(0.07, 0.01, 0.02), crackMask * 0.92);
      col += uGold * crackMask * 0.08 * (1.0 - uCrack);
    }

    gl_FragColor = vec4(col, uAlpha);
  }
`

const CRUMB_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

const CRUMB_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  varying vec3 vNormal;
  uniform vec3 uWaxBase;
  uniform vec3 uWaxWarm;
  uniform float uAlpha;
  void main() {
    vec3 lightDir = normalize(vec3(0.4, 0.6, 0.85));
    float diff = max(dot(vNormal, lightDir), 0.0);
    vec3 col = mix(uWaxBase * 0.65, uWaxWarm * 1.1, diff);
    gl_FragColor = vec4(col, uAlpha);
  }
`

export function WaxSealNote() {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sealBtnRef = useRef<HTMLButtonElement>(null)
  const cursorRingRef = useRef<HTMLSpanElement>(null)
  const btnRectRef = useRef<DOMRect | null>(null)
  const notePanelRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  const [phase, setPhase] = useState<SealPhase>('sealed')
  const [hovered, setHovered] = useState(false)
  const [useFallback, setUseFallback] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [meltIn, setMeltIn] = useState(false)
  const [noteCopied, setNoteCopied] = useState(false)

  const phaseRef = useRef<SealPhase>('sealed')
  const mouseDownOnBackdropRef = useRef(false)
  const noteCopyTimerRef = useRef<number | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const crackBufRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const triggerCrackRef = useRef<((u: number, v: number) => void) | null>(null)
  const resetSealRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    let cancelled = false
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = AudioCtx ? new AudioCtx() : null
    audioCtxRef.current = ctx

    if (ctx) {
      fetch('/crack%20sound.mp3')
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
          crackBufRef.current = { buffer, offset: firstSound }
        })
        .catch(() => {})
    }

    return () => {
      cancelled = true
      ctx?.close().catch(() => {})
      audioCtxRef.current = null
      crackBufRef.current = null
    }
  }, [])

  const playCrackSound = useCallback(() => {
    try {
      const ctx = audioCtxRef.current
      if (!ctx) return
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {})
      }
      const decoded = crackBufRef.current
      if (!decoded) {
        playFallbackCrack(ctx)
        return
      }
      const now = ctx.currentTime
      const src = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()

      src.buffer = decoded.buffer
      filter.type = 'lowpass'
      filter.frequency.value = 1350
      filter.Q.value = 0.6

      // Subtle, quiet wax crack
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.055, now + 0.01)

      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(0, decoded.offset)
    } catch {
      // Ignore audio errors
    }
  }, [])

  useEffect(() => {
    phaseRef.current = phase
    if (phase !== 'sealed' && cursorRingRef.current) {
      cursorRingRef.current.classList.remove('active')
    }
  }, [phase])

  // Track reduced motion & small-screen / WebGL fallback
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const checkEnv = () => {
      setReducedMotion(mq.matches)
      const small = window.innerWidth < 700
      let hasWebGL = false
      try {
        const test = document.createElement('canvas')
        hasWebGL = Boolean(test.getContext('webgl2') || test.getContext('webgl'))
      } catch {
        // WebGL unavailable
      }
      setUseFallback(small || !hasWebGL)
      btnRectRef.current = null
    }
    checkEnv()
    const invalidateRect = () => {
      btnRectRef.current = null
    }
    mq.addEventListener('change', checkEnv)
    window.addEventListener('resize', checkEnv)
    window.addEventListener('scroll', invalidateRect, { passive: true })
    return () => {
      mq.removeEventListener('change', checkEnv)
      window.removeEventListener('resize', checkEnv)
      window.removeEventListener('scroll', invalidateRect)
      if (noteCopyTimerRef.current !== null) window.clearTimeout(noteCopyTimerRef.current)
    }
  }, [])

  // Lazy-load Three.js slightly before section scrolls into view
  useEffect(() => {
    if (useFallback || reducedMotion) return
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    let disposed = false
    let inView = false
    let cleanupThree: (() => void) | null = null

    const initThree = async () => {
      const THREE = await import('three')
      if (disposed) return

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20)
      camera.position.set(0, 0, 4.4)

      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      renderer.setPixelRatio(dpr)
      renderer.setSize(SEAL_CONFIG.canvasSize, SEAL_CONFIG.canvasSize, false)

      const stampCanvas = createEmbossedTexture()
      const stampTexture = new THREE.CanvasTexture(stampCanvas)
      const crackCanvas = createCrackTexture()
      const crackTexture = new THREE.CanvasTexture(crackCanvas)

      // Build organic poured-wax geometry (subdivided disc with bulging rim)
      const buildOrganicSealGeo = (
        radialSegs: number,
        thetaStart = 0,
        thetaLength = Math.PI * 2,
      ) => {
        const geo = new THREE.CylinderGeometry(
          1,
          1.03,
          0.18,
          radialSegs,
          1,
          false,
          thetaStart,
          thetaLength,
        )
        const pos = geo.attributes.position
        const arr = pos.array as Float32Array
        for (let i = 0; i < arr.length; i += 3) {
          const x = arr[i]
          const y = arr[i + 1]
          const z = arr[i + 2]
          // Rotate cylinder axis from Y to Z so front face faces camera
          const nx = x
          const ny = z
          const nz = y
          const r = Math.hypot(nx, ny)
          const ang = Math.atan2(ny, nx)
          const wobble =
            1 + (organicNoise(Math.cos(ang) * 2.1 + 4, Math.sin(ang) * 2.1 + 4) - 0.5) * 0.14
          const rimBump = r > 0.72 ? Math.sin(((r - 0.72) / 0.31) * Math.PI) * 0.12 : -0.03
          arr[i] = nx * wobble
          arr[i + 1] = ny * wobble
          arr[i + 2] = nz + (nz > 0 ? rimBump : 0)
        }
        pos.needsUpdate = true
        geo.computeVertexNormals()
        return geo
      }

      const uniforms = {
        uTime: { value: 0 },
        uHover: { value: 0 },
        uCrack: { value: 0 },
        uAlpha: { value: 1 },
        uMelt: { value: 0 },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uClickPos: { value: new THREE.Vector2(0, 0) },
        uStampMap: { value: stampTexture },
        uCrackMap: { value: crackTexture },
        uWaxBase: { value: new THREE.Color(SEAL_CONFIG.colors.waxBase) },
        uWaxCrevice: { value: new THREE.Color(SEAL_CONFIG.colors.waxCrevice) },
        uWaxWarm: { value: new THREE.Color(SEAL_CONFIG.colors.waxWarm) },
        uGold: { value: new THREE.Color(SEAL_CONFIG.colors.gold) },
      }

      const mainGeo = buildOrganicSealGeo(48)
      const mainMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: WAX_VERTEX_SHADER,
        fragmentShader: WAX_FRAGMENT_SHADER,
        transparent: true,
      })
      const mainMesh = new THREE.Mesh(mainGeo, mainMat)
      scene.add(mainMesh)

      // Pre-build 8 lightweight wedge shards for the break animation
      interface ShardState {
        mesh: InstanceType<typeof THREE.Mesh>
        vx: number
        vy: number
        vz: number
        rx: number
        ry: number
        rz: number
        bounced: boolean
      }
      const shardGroup = new THREE.Group()
      shardGroup.visible = true
      scene.add(shardGroup)

      const shards: ShardState[] = []
      const slice = (Math.PI * 2) / SEAL_CONFIG.shardCount
      for (let i = 0; i < SEAL_CONFIG.shardCount; i++) {
        const sGeo = buildOrganicSealGeo(10, i * slice, slice * 0.96)
        const sMesh = new THREE.Mesh(sGeo, mainMat)
        shardGroup.add(sMesh)
        const midAng = i * slice + slice * 0.5
        shards.push({
          mesh: sMesh,
          vx: Math.cos(midAng) * (0.9 + Math.random() * 0.8),
          vy: Math.sin(midAng) * (0.6 + Math.random() * 0.7) + 0.5,
          vz: 0.3 + Math.random() * 0.6,
          rx: (Math.random() - 0.5) * 4,
          ry: (Math.random() - 0.5) * 4,
          rz: (Math.random() - 0.5) * 3,
          bounced: false,
        })
      }

      // Lightweight instanced wax crumbs (custom shader, no PBR overhead)
      const crumbGeo = new THREE.IcosahedronGeometry(0.035, 0)
      const crumbUniforms = {
        uWaxBase: { value: new THREE.Color(SEAL_CONFIG.colors.waxBase) },
        uWaxWarm: { value: new THREE.Color(SEAL_CONFIG.colors.waxWarm) },
        uAlpha: { value: 1 },
      }
      const crumbMat = new THREE.ShaderMaterial({
        uniforms: crumbUniforms,
        vertexShader: CRUMB_VERTEX_SHADER,
        fragmentShader: CRUMB_FRAGMENT_SHADER,
        transparent: true,
      })
      const crumbs = new THREE.InstancedMesh(crumbGeo, crumbMat, SEAL_CONFIG.crumbCount)
      crumbs.visible = true
      scene.add(crumbs)

      // Pre-compile all shaders while objects are visible so click/shatter never hitches
      renderer.compile(scene, camera)
      shardGroup.visible = false
      crumbs.visible = false

      const crumbData = Array.from({ length: SEAL_CONFIG.crumbCount }, () => ({
        x: 0,
        y: 0,
        z: 0,
        vx: (Math.random() - 0.5) * 2.4,
        vy: Math.random() * 1.6,
        vz: Math.random() * 1.2,
        scale: 0.6 + Math.random() * 0.9,
      }))
      const dummyPos = new THREE.Vector3()
      const dummyScale = new THREE.Vector3()
      const dummyQuat = new THREE.Quaternion()
      const dummyEuler = new THREE.Euler()
      const dummyMat = new THREE.Matrix4()

      // Animation state
      let targetHover = 0
      let smoothHover = 0
      const targetPtr = { x: 0.5, y: 0.5 }
      const smoothPtr = { x: 0.5, y: 0.5 }
      let crackProgress = 0
      let shatterTime = 0
      let meltProgress = 0
      let elapsed = 0
      let lastNow = performance.now()
      let rafId = 0

      triggerCrackRef.current = (u: number, v: number) => {
        uniforms.uClickPos.value.set((u - 0.5) * 2, (v - 0.5) * 2)
        crackProgress = 0.001
        shatterTime = 0
        setPhase('cracking')
      }

      resetSealRef.current = () => {
        crackProgress = 0
        shatterTime = 0
        meltProgress = 1
        uniforms.uCrack.value = 0
        uniforms.uAlpha.value = 1
        crumbUniforms.uAlpha.value = 1
        mainMesh.visible = true
        shardGroup.visible = false
        crumbs.visible = false
        for (let i = 0; i < shards.length; i++) {
          shards[i].mesh.position.set(0, 0, 0)
          shards[i].mesh.rotation.set(0, 0, 0)
          shards[i].bounced = false
          const midAng = i * slice + slice * 0.5
          shards[i].vx = Math.cos(midAng) * (0.9 + Math.random() * 0.8)
          shards[i].vy = Math.sin(midAng) * (0.6 + Math.random() * 0.7) + 0.5
        }
        setPhase('sealed')
      }

      const onPointerMove = (e: PointerEvent) => {
        if (!btnRectRef.current) {
          btnRectRef.current = canvas.getBoundingClientRect()
        }
        const rect = btnRectRef.current
        if (!rect || rect.width <= 0) return
        const localX = e.clientX - rect.left
        const localY = e.clientY - rect.top
        targetPtr.x = Math.max(0, Math.min(1, localX / rect.width))
        targetPtr.y = Math.max(0, Math.min(1, 1 - localY / rect.height))

        if (phaseRef.current === 'sealed' && cursorRingRef.current) {
          cursorRingRef.current.style.transform = `translate3d(${(localX - 13).toFixed(1)}px, ${(localY - 13).toFixed(1)}px, 0)`
          cursorRingRef.current.classList.add('active')
        }
      }
      const onPointerEnter = () => {
        targetHover = 1
        btnRectRef.current = canvas.getBoundingClientRect()
      }
      const onPointerLeave = () => {
        targetHover = 0
        targetPtr.x = 0.5
        targetPtr.y = 0.5
        btnRectRef.current = null
        cursorRingRef.current?.classList.remove('active')
      }

      const btn = sealBtnRef.current
      btn?.addEventListener('pointermove', onPointerMove, { passive: true })
      btn?.addEventListener('pointerenter', onPointerEnter, { passive: true })
      btn?.addEventListener('pointerleave', onPointerLeave, { passive: true })

      const animate = (now: number) => {
        rafId = requestAnimationFrame(animate)
        const curPhase = phaseRef.current
        if (!inView || document.hidden || curPhase === 'open' || curPhase === 'refolding') {
          lastNow = now
          return
        }

        const dt = Math.min((now - lastNow) / 1000, 0.05)
        lastNow = now
        elapsed += dt

        smoothHover += (targetHover - smoothHover) * Math.min(1, 8 * dt)
        smoothPtr.x += (targetPtr.x - smoothPtr.x) * Math.min(1, 10 * dt)
        smoothPtr.y += (targetPtr.y - smoothPtr.y) * Math.min(1, 10 * dt)

        uniforms.uTime.value = elapsed
        uniforms.uHover.value = smoothHover
        uniforms.uPointer.value.set(smoothPtr.x, smoothPtr.y)

        if (meltProgress > 0) {
          meltProgress = Math.max(0, meltProgress - dt * 1.4)
          uniforms.uMelt.value = meltProgress
        }

        if (curPhase === 'sealed') {
          const breathe = 1 + Math.sin(elapsed * 1.5) * 0.01
          const meltScale = meltProgress > 0 ? 0.6 + (1 - meltProgress) * 0.4 : 1
          const s = breathe * meltScale
          mainMesh.scale.set(s, s, s)

          // Tilt toward cursor (max ~12 deg = 0.21 rad)
          const maxTilt = 0.21 * smoothHover
          mainMesh.rotation.y = (smoothPtr.x - 0.5) * 2 * maxTilt
          mainMesh.rotation.x = -(smoothPtr.y - 0.5) * 2 * maxTilt
          camera.position.set(0, 0, 4.4)
        } else if (curPhase === 'cracking') {
          crackProgress = Math.min(1, crackProgress + dt / SEAL_CONFIG.crackDurationSec)
          const eased = 1 - Math.pow(1 - crackProgress, 3)
          uniforms.uCrack.value = eased

          // Subtle camera shake (< 4px equivalent)
          const shake = Math.sin(elapsed * 55) * 0.018 * (1 - eased)
          camera.position.set(shake, shake * 0.7, 4.4)

          if (crackProgress >= 1) {
            mainMesh.visible = false
            shardGroup.visible = true
            crumbs.visible = true
            for (const c of crumbData) {
              c.x = (Math.random() - 0.5) * 0.4
              c.y = (Math.random() - 0.5) * 0.4
              c.z = 0
              c.vx = (Math.random() - 0.5) * 2.4
              c.vy = Math.random() * 1.6
              c.vz = Math.random() * 1.2
            }
            setPhase('shattering')
          }
        } else if (curPhase === 'shattering') {
          shatterTime += dt
          camera.position.set(0, 0, 4.4)
          const alpha = Math.max(0, 1 - shatterTime / 0.85)
          uniforms.uAlpha.value = alpha
          crumbUniforms.uAlpha.value = alpha

          for (const sh of shards) {
            sh.vy -= 4.2 * dt
            sh.mesh.position.x += sh.vx * dt
            sh.mesh.position.y += sh.vy * dt
            sh.mesh.position.z += sh.vz * dt
            if (!sh.bounced && sh.mesh.position.y < -0.9) {
              sh.vy = Math.abs(sh.vy) * 0.32
              sh.bounced = true
            }
            sh.mesh.rotation.x += sh.rx * dt
            sh.mesh.rotation.y += sh.ry * dt
            sh.mesh.rotation.z += sh.rz * dt
          }

          for (let i = 0; i < crumbData.length; i++) {
            const c = crumbData[i]
            c.vy -= 4.5 * dt
            c.x += c.vx * dt
            c.y += c.vy * dt
            c.z += c.vz * dt
            dummyPos.set(c.x, c.y, c.z)
            dummyEuler.set(shatterTime * 3 + i, shatterTime * 2, 0)
            dummyQuat.setFromEuler(dummyEuler)
            dummyScale.set(c.scale, c.scale, c.scale)
            dummyMat.compose(dummyPos, dummyQuat, dummyScale)
            crumbs.setMatrixAt(i, dummyMat)
          }
          crumbs.instanceMatrix.needsUpdate = true

          if (alpha <= 0.01) {
            shardGroup.visible = false
            crumbs.visible = false
            setPhase('open')
          }
        }

        renderer.render(scene, camera)
      }

      rafId = requestAnimationFrame(animate)

      cleanupThree = () => {
        cancelAnimationFrame(rafId)
        btn?.removeEventListener('pointermove', onPointerMove)
        btn?.removeEventListener('pointerenter', onPointerEnter)
        btn?.removeEventListener('pointerleave', onPointerLeave)
        mainGeo.dispose()
        for (const sh of shards) sh.mesh.geometry.dispose()
        crumbGeo.dispose()
        mainMat.dispose()
        crumbMat.dispose()
        stampTexture.dispose()
        crackTexture.dispose()
        renderer.dispose()
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting)
        if (inView && !cleanupThree && !disposed) {
          initThree()
        }
      },
      { rootMargin: '400px 0px', threshold: 0.01 },
    )
    observer.observe(container)

    return () => {
      disposed = true
      observer.disconnect()
      cleanupThree?.()
      triggerCrackRef.current = null
      resetSealRef.current = null
    }
  }, [useFallback, reducedMotion])

  const handleClose = useCallback(() => {
    if (phaseRef.current !== 'open') return
    if (reducedMotion || useFallback) {
      setPhase('sealed')
      setMeltIn(true)
      setTimeout(() => setMeltIn(false), 600)
      setTimeout(() => sealBtnRef.current?.focus(), 40)
      return
    }
    setPhase('refolding')
    setTimeout(() => {
      resetSealRef.current?.()
      setMeltIn(true)
      setTimeout(() => setMeltIn(false), 650)
      setTimeout(() => sealBtnRef.current?.focus(), 40)
    }, 430)
  }, [reducedMotion, useFallback])

  // Focus trap & Esc to close while note panel is open
  useEffect(() => {
    if (phase !== 'open') return
    closeBtnRef.current?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        handleClose()
        return
      }
      if (e.key === 'Tab' && notePanelRef.current) {
        const focusables = notePanelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [phase, handleClose])

  const handleSealClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (phase !== 'sealed') return
    playCrackSound()
    if (reducedMotion) {
      setPhase('open')
      return
    }
    if (useFallback || !triggerCrackRef.current) {
      setPhase('shattering')
      requestAnimationFrame(() => setPhase('open'))
      return
    }
    const rect = btnRectRef.current ?? e.currentTarget.getBoundingClientRect()
    const u = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5
    const v = rect.height > 0 ? 1 - (e.clientY - rect.top) / rect.height : 0.5
    triggerCrackRef.current(u, v)
  }

  const showLetter = phase === 'shattering' || phase === 'open' || phase === 'refolding'
  const hideSealBtn = phase === 'open' || phase === 'refolding'

  return (
    <div className="wax-seal-column" ref={containerRef}>
      <span className="wax-seal-eyebrow">A NOTE, SEALED</span>

      <div className="wax-seal-stage">
        <button
          ref={sealBtnRef}
          type="button"
          className={`wax-seal-btn${useFallback || reducedMotion ? ' fallback' : ''}${meltIn ? ' melt-in' : ''}${phase === 'cracking' ? ' is-cracking' : ''}${phase === 'shattering' ? ' is-shattering' : ''}${hideSealBtn ? ' is-hidden' : ''}`}
          aria-label="Open sealed note"
          aria-hidden={hideSealBtn}
          tabIndex={hideSealBtn ? -1 : 0}
          onClick={handleSealClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          {/* Warm-brown contact shadow */}
          <span className="wax-contact-shadow" aria-hidden="true" />

          {useFallback || reducedMotion ? (
            <span className="wax-css-seal" aria-hidden="true">
              <span className="wax-css-ring">{SEAL_CONFIG.initial}</span>
            </span>
          ) : (
            <canvas
              ref={canvasRef}
              width={SEAL_CONFIG.canvasSize}
              height={SEAL_CONFIG.canvasSize}
              className="wax-seal-canvas"
            />
          )}

          {/* Faint gold ring following mouse inside canvas (updated via ref, zero re-renders) */}
          {!useFallback && !reducedMotion && (
            <span ref={cursorRingRef} className="wax-cursor-ring" aria-hidden="true" />
          )}
        </button>
      </div>

      <span className={`wax-seal-hint${hovered && phase === 'sealed' ? ' show' : ''}`}>
        Break the seal
      </span>

      {/* Centered modal window rendered via portal so page layout never shifts or overlaps */}
      {showLetter &&
        createPortal(
          <div
            className={`note-modal-backdrop${phase === 'open' ? ' open' : ''}${phase === 'refolding' ? ' refolding' : ''}`}
            onPointerDown={(e) => {
              mouseDownOnBackdropRef.current = e.target === e.currentTarget
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) {
                handleClose()
              }
              mouseDownOnBackdropRef.current = false
            }}
          >
            <div
              ref={notePanelRef}
              className={`sealed-note-panel${phase === 'open' ? ' unfolded' : ''}${phase === 'refolding' ? ' refolding' : ''}${noteCopied ? ' is-copied' : ''}`}
              role="dialog"
              aria-modal="true"
              aria-label="What I kept in mind"
              data-lenis-prevent
              onCopy={() => {
                const selected = window.getSelection()?.toString().trim()
                if (!selected) return
                setNoteCopied(true)
                if (noteCopyTimerRef.current !== null) window.clearTimeout(noteCopyTimerRef.current)
                noteCopyTimerRef.current = window.setTimeout(() => setNoteCopied(false), 1400)
              }}
            >
              <div className="note-fold-flap" aria-hidden="true" />
              <div className="note-content">
                <div className="note-header">
                  <h3>What I kept in mind</h3>
                  <button
                    ref={closeBtnRef}
                    type="button"
                    className="note-close-btn"
                    onClick={handleClose}
                    aria-label="Close note"
                  >
                    &times;
                  </button>
                </div>
                <div className="note-gold-rule" aria-hidden="true" />
                <div className="note-body">
                  {NOTE_TEXT.map((line, i) => (
                    <p
                      key={i}
                      className="note-line"
                      style={{ transitionDelay: `${160 + i * 40}ms` }}
                    >
                      {line}
                    </p>
                  ))}
                </div>
                <div
                  className="note-signature"
                  style={{ transitionDelay: `${160 + NOTE_TEXT.length * 40}ms` }}
                >
                  Written by me, with care
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
