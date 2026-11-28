import { useCallback, useEffect, useRef } from 'react'

interface UseSelectSoundOptions {
  enabled: boolean
  gain?: number
}

/**
 * Lazily preloads `/select sound.mp3` (trimming leading silence) and plays
 * subtly pitched hover/focus feedback via Web Audio API.
 */
export function useSelectSound({ enabled, gain = 0.2 }: UseSelectSoundOptions) {
  const audioCtxRef = useRef<AudioContext | null>(null)
  const bufferRef = useRef<{ buffer: AudioBuffer; offset: number } | null>(null)
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set())
  const loadedRef = useRef(false)

  useEffect(() => {
    if (!enabled || loadedRef.current) return
    loadedRef.current = true

    let cancelled = false
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = AudioCtx ? new AudioCtx() : null
    audioCtxRef.current = ctx

    if (ctx) {
      fetch('/select%20sound.mp3')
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
          bufferRef.current = { buffer, offset: firstSound }
        })
        .catch(() => {})
    }

    const activeSources = activeSourcesRef.current
    return () => {
      cancelled = true
      loadedRef.current = false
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
      bufferRef.current = null
    }
  }, [enabled])

  const resume = useCallback(() => {
    const ctx = audioCtxRef.current
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  }, [])

  const stopAll = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop()
      } catch {
        // Ignore already stopped source
      }
    })
    activeSourcesRef.current.clear()
  }, [])

  const play = useCallback(
    (index = 0) => {
      const ctx = audioCtxRef.current
      const decoded = bufferRef.current
      if (!ctx || !decoded) return
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {})
      }
      const source = ctx.createBufferSource()
      const gainNode = ctx.createGain()
      source.buffer = decoded.buffer
      source.playbackRate.value = 0.96 + (index % 4) * 0.04
      gainNode.gain.value = gain
      source.connect(gainNode)
      gainNode.connect(ctx.destination)
      activeSourcesRef.current.add(source)
      source.onended = () => activeSourcesRef.current.delete(source)
      source.start(0, decoded.offset)
    },
    [gain],
  )

  return { play, stopAll, resume }
}
