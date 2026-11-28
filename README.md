# Visuruthikkumararayan — Interactive Portfolio

An editorial, scroll-driven interactive portfolio website built around deliberate pacing, tactile interactions, and layered reveals.

---

## Features & Sections

1. **Preloader & 60fps Scroll Frame Sequence (`src/App.tsx`)**
   - Preloads a 298-frame WebP sequence (`public/frames.json`, `public/frames/`), decodes upcoming frames ahead of the scroll position (`warm()`), and blends neighboring frames onto a sticky `<canvas>`.
   - Smoothly crossfades into `light-image.png` and `bgcolor.png` as the intro section (`I · SYSTEMS & CRAFT`) concludes.
   - Uses **Lenis** for smooth scrolling synced to **GSAP ScrollTrigger**, with a hairline top progress bar (`.scroll-thread`) that pauses at 58% until the lamp cord is pulled.

2. **Interactive Lamp Pull Cord (`src/components/PullCord.tsx`)**
   - SVG hanging brass pull cord driven by a 60fps spring-pendulum physics loop that reacts to pointer dragging, clicks, and scroll velocity.
   - Plays `public/Light Switch Pull.mp3` through a Web Audio low-pass filter on pull.
   - Illuminates the stage with a warm lamp glow, drifting dust motes, damped mouse parallax, the `"First Principles & Systems"` panel, and the bookshelf.

3. **Smoked-Glass Bookshelf (`src/components/Bookshelf.tsx`)**
   - Single-row cabinet with a draggable/clickable smoked-glass sliding door (`public/swoosh.mp3`).
   - Displays four book covers (`public/books/`) with hover/focus inspection and pitched Web Audio click feedback (`public/select sound.mp3`).
   - A scroll-scrubbed gold loop arrow guides the scroll from this stage into the next section.

4. **Editorial Theme Transition & Interactive Duck Lake (`src/components/FluidBackground.tsx`, `src/components/DuckLake.tsx`)**
   - Scroll-scrubbed transition expands a centered rectangle into a vertical pillar and then full-viewport warm cream paper (`#FFF6E3`).
   - **Fluid Shader (`FluidBackground.tsx`):** Three.js custom GLSL fragment shader using 4-octave domain-warped FBM, pointer velocity swirl, up to 10 interfering ripples, film grain, and adaptive resolution scaling. Also publishes fluid energy via `useFluidEnergy.ts` for subtle UI glow reactivity.
   - **Duck Lake (`DuckLake.tsx`):** 2D canvas pond layered over the framed fluid canvas. Clicking spawns up to 8 swimming ducks that emit wake ripples into the WebGL fluid, steer away from the cursor, respond to scroll momentum, quack (`public/duck quuack.mp3`), and show thought bubbles when clicked.

5. **Conclusion & 3D Wax Seal Note (`src/components/WaxSealNote.tsx`)**
   - A subtle, scroll-drawn maroon SVG arrow connects the top-left of the Duck Lake section directly into `TO CONCLUDE`.
   - Includes `"Still Learning, Always Scaling"` copy, links to Twitter/X, GitHub, and `public/resume.png`, plus an interactive 3D wax seal.
   - **3D Wax Seal:** Built with Three.js and custom GLSL shaders (embossed `'A'` stamp bump map, pointer-following lighting & cursor ring, precomputed Voronoi crack texture, 8 fracturing shards, and 18 instanced wax crumbs) with `public/crack sound.mp3` played subtly via Web Audio API.
   - **Unfolding Note Modal:** Clicking the seal shatters it and unfolds a centered parchment note (`"What I kept in mind"`) rendered via React portal (`createPortal`). Clicking outside, pressing `Escape`, or clicking close refolds the note and melts the seal back. Includes a CSS fallback for small screens and `prefers-reduced-motion`.

6. **Ambient Audio & Custom Copy Toast (`src/components/AmbientAudio.tsx`, `src/App.tsx`)**
   - Corner audio toggle running a dual-deck crossfading player for `public/gustavo-santaolalla-endless-flight-babel-soundtrack-ylnuun.mp3` with smooth fade-in/fade-out.
   - Global `copy` listener shows a floating toast notification (`COPIED TO CLIPBOARD`), with custom maroon selection colors and a distinct parchment/maroon toast (`COPIED FROM THE NOTE`) when copying inside the sealed note.

---

## Tech Stack

- **Framework & Language:** React 19, TypeScript, Vite
- **Animation & Smooth Scroll:** GSAP (`ScrollTrigger`), Lenis
- **3D & Shaders:** Three.js (`WebGLRenderer`, custom GLSL vertex/fragment shaders)
- **2D Graphics & UI:** HTML5 Canvas 2D, SVG, CSS custom properties
- **Audio:** Web Audio API (filtered buffer playback & synthesized fallback), dual-deck HTMLAudio crossfader
- **Typography:** Google Fonts (`Fraunces`, `Great Vibes`, `Plus Jakarta Sans`)
- **Linting:** ESLint (`eslint`, `typescript-eslint`)

---

## Project Structure

```text
├── index.html                    # Fonts & document entry
├── public/                       # Frame sequence (frames.json + frames/), images, book covers, audio
└── src/
    ├── App.tsx                   # Main scroll orchestration, frame sequence, transitions & layout
    ├── App.css / index.css       # Editorial styling, paper theme, modal & responsive rules
    ├── main.tsx                  # React root entry
    ├── components/
    │   ├── AmbientAudio.tsx      # Crossfading ambient soundtrack toggle
    │   ├── Bookshelf.tsx         # Sliding glass-door bookshelf
    │   ├── DuckLake.tsx          # Interactive 2D swimming ducks & thought bubbles
    │   ├── FluidBackground.tsx   # WebGL domain-warped fluid & ripple shader
    │   ├── PullCord.tsx          # Spring-physics SVG lamp pull cord
    │   └── WaxSealNote.tsx       # 3D shattering wax seal & unfolding note modal
    ├── config/
    │   └── fluidConfig.ts        # Fluid palette & shader parameters
    ├── hooks/
    │   └── useFluidEnergy.ts     # Shared pointer/ripple energy subscription hook
    └── types/
        └── three.d.ts            # Three.js module declarations
```

---

## Scripts

```bash
npm run dev      # Start local Vite dev server
npm run build    # Type-check (tsc -b) and build production bundle
npm run lint     # Run ESLint across the project
npm run preview  # Preview production build
```
