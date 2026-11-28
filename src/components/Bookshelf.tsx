import { useEffect, useRef, useState } from 'react'

export interface Book {
  title: string
  author: string
  color: string
  /** Put your cover image in public/books/ and set e.g. '/books/thinking-in-systems.jpg' */
  image?: string
}

/**
 * Add or remove books here.
 * To show a front-page cover image, put the file in `public/books/`
 * and set `image: '/books/filename.jpg'` on the book below.
 */
const BOOKS: Book[] = [
  {
    title: 'The Alchemist',
    author: 'Paulo Coelho',
    color: '#1f1618',
    image: '/books/alchemist.webp',
  },
  {
    title: 'Deep Work',
    author: 'Cal Newport',
    color: '#151d22',
    image: '/books/deep work.webp',
  },
  {
    title: 'Complete Chanakya Neeti',
    author: 'Chanakya',
    color: '#1e1a16',
    image: '/books/chanakyane.webp',
  },
  {
    title: 'White Nights',
    author: 'Fyodor Dostoyevsky',
    color: '#211914',
    image: '/books/whitenights.webp',
  },
]

interface BookshelfProps {
  visible: boolean
}

export function Bookshelf({ visible }: BookshelfProps) {
  const [open, setOpen] = useState(false)
  const [dragPct, setDragPct] = useState<number | null>(null)
  const [hoveredBook, setHoveredBook] = useState<Book | null>(null)
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})

  const doorRef = useRef<HTMLDivElement>(null)
  const swooshRef = useRef<HTMLAudioElement | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const selectBufferRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set())
  const dragRef = useRef({ active: false, startX: 0, width: 1, moved: false, pct: 0 })
  const audioLoadedRef = useRef(false)

  useEffect(() => {
    if (!visible || audioLoadedRef.current) return
    audioLoadedRef.current = true

    const swoosh = new Audio('/swoosh.mp3')
    swoosh.preload = 'auto'
    swoosh.volume = 0.7
    swooshRef.current = swoosh

    let cancelled = false
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = AudioCtx ? new AudioCtx() : null
    audioCtxRef.current = ctx

    if (ctx) {
      fetch('/select%20sound.mp3')
        .then((r) => r.arrayBuffer())
        .then((arr) => ctx.decodeAudioData(arr))
        .then((buffer) => {
          if (cancelled) return
          // Trim any leading silence so hover feedback is instantaneous
          const data = buffer.getChannelData(0)
          let firstSound = 0
          for (let i = 0; i < data.length; i++) {
            if (Math.abs(data[i]) > 0.015) {
              firstSound = Math.max(0, i / buffer.sampleRate - 0.004)
              break
            }
          }
          selectBufferRef.current = { buffer, offset: firstSound }
        })
        .catch(() => {})
    }

    const activeSources = activeSourcesRef.current
    return () => {
      cancelled = true
      audioLoadedRef.current = false
      swoosh.pause()
      swooshRef.current = null
      activeSources.forEach((src) => {
        try {
          src.stop()
        } catch {
          // Ignore already stopped source
        }
      })
      activeSources.clear()
      ctx?.close().catch(() => {})
      audioCtxRef.current = null
      selectBufferRef.current = null
    }
  }, [visible])

  const playSelectSound = (index: number) => {
    const ctx = audioCtxRef.current
    const decoded = selectBufferRef.current
    if (!open || !ctx || !decoded) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = decoded.buffer
    source.playbackRate.value = 0.96 + (index % 4) * 0.04
    gain.gain.value = 0.24
    source.connect(gain)
    gain.connect(ctx.destination)
    activeSourcesRef.current.add(source)
    source.onended = () => activeSourcesRef.current.delete(source)
    source.start(0, decoded.offset)
  }

  const closeShelf = () => {
    setOpen(false)
    setHoveredBook(null)
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop()
      } catch {
        // Ignore already stopped source
      }
    })
    activeSourcesRef.current.clear()
  }

  const openShelf = () => {
    setOpen(true)
    audioCtxRef.current?.resume().catch(() => {})
    const audio = swooshRef.current
    if (audio) {
      audio.currentTime = 0
      audio.play().catch(() => {})
    }
  }

  const handleDoorPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (open || !doorRef.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const width = doorRef.current.offsetWidth || 380
    dragRef.current = { active: true, startX: e.clientX, width, moved: false, pct: 0 }
    setDragPct(0)
  }

  const handleDoorPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d.active) return
    const delta = e.clientX - d.startX
    if (Math.abs(delta) > 5) d.moved = true
    const pct = Math.max(0, Math.min(100, (Math.max(0, delta) / d.width) * 100))
    d.pct = pct
    setDragPct(pct)
  }

  const handleDoorPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current
    if (!d.active) return
    d.active = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if capture already released
    }
    setDragPct(null)
    if (!d.moved || d.pct >= 28) {
      openShelf()
    }
  }

  const doorStyle =
    dragPct !== null
      ? { transform: `translateX(${dragPct}%)`, transition: 'none' }
      : undefined

  return (
    <div
      className={`bookshelf-wrap${visible ? ' visible' : ''}${open ? ' is-open' : ''}`}
      aria-hidden={!visible}
    >
      <div className="bookshelf-frame">
        {open && (
          <div className="bookshelf-header">
            <button
              type="button"
              className="bookshelf-btn"
              onClick={closeShelf}
              aria-label="Close bookshelf"
            >
              CLOSE
            </button>
          </div>
        )}

        <div className="bookshelf-cabinet">
          <div className="bookshelf-interior">
            <div className="shelf-row">
              <div className="shelf-books">
                {BOOKS.map((book, index) => {
                  const showPhoto = Boolean(book.image && !brokenImages[book.title])
                  return (
                    <button
                      key={book.title}
                      type="button"
                      className="book-spine"
                      style={{ backgroundColor: book.color }}
                      onMouseEnter={() => {
                        setHoveredBook(book)
                        playSelectSound(index)
                      }}
                      onMouseLeave={() => setHoveredBook(null)}
                      onFocus={() => setHoveredBook(book)}
                      onBlur={() => setHoveredBook(null)}
                      aria-label={`${book.title} by ${book.author}`}
                    >
                      {showPhoto ? (
                        <img
                          src={book.image}
                          alt={book.title}
                          className="book-photo"
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [book.title]: true }))
                          }
                        />
                      ) : (
                        <span className="book-edge" />
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="shelf-plank" />
            </div>
          </div>

          <div
            ref={doorRef}
            className="bookshelf-glass-door"
            style={doorStyle}
            role="button"
            tabIndex={visible && !open ? 0 : -1}
            aria-label="Slide or click to open bookshelf"
            onPointerDown={handleDoorPointerDown}
            onPointerMove={handleDoorPointerMove}
            onPointerUp={handleDoorPointerUp}
            onPointerCancel={handleDoorPointerUp}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                openShelf()
              }
            }}
          >
            <span className="glass-handle" aria-hidden="true" />
            <span className="doors-caption">SLIDE TO OPEN</span>
          </div>
        </div>

        <div className="bookshelf-footer">
          {open ? (
            hoveredBook ? (
              <>
                <strong>{hoveredBook.title}</strong>
                <span>{hoveredBook.author}</span>
              </>
            ) : (
              <span className="bookshelf-hint">HOVER TO INSPECT</span>
            )
          ) : (
            <span className="bookshelf-hint">BOOKS READ</span>
          )}
        </div>
      </div>
    </div>
  )
}
