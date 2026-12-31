import { Pause, Play, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { audioSource } from '../services/chat'

type Playback = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'failed'

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}

export function VoicePlayer({ path, duration }: { path: string; duration: number }) {
  const player = useRef<HTMLAudioElement>(null)
  const loading = useRef(false)
  const source = useRef('')
  const recorded = Math.max(0.001, duration / 1000)
  const [state, setState] = useState<Playback>('idle')
  const [timing, setTiming] = useState({ position: 0, total: recorded, seekable: false })

  const sync = useCallback(() => {
    const audio = player.current
    if (!audio) return
    // MediaRecorder WebM often has no duration metadata initially.
    // Always use the media clock, not a separate wall-clock animation.
    const position = Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0
    const actual = audio.duration
    const total =
      Number.isFinite(actual) && actual > 0
        ? Math.max(actual, position)
        : audio.ended && position > 0
          ? position
          : Math.max(recorded, position)
    const seekable = audio.readyState >= 1 && audio.seekable.length > 0
    setTiming((old) =>
      old.position === position && old.total === total && old.seekable === seekable
        ? old
        : { position, total, seekable },
    )
  }, [recorded])

  useEffect(() => {
    const audio = player.current!
    return () => {
      audio.pause()
      if (source.current.startsWith('blob:')) URL.revokeObjectURL(source.current)
      source.current = ''
    }
  }, [])

  useEffect(() => {
    if (state !== 'playing') return
    let frame = 0
    const tick = () => {
      sync()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [state, sync])

  async function toggle() {
    const audio = player.current
    if (!audio || loading.current) return
    if (!audio.paused && !audio.ended) {
      audio.pause()
      sync()
      setState('paused')
      return
    }
    loading.current = true
    setState('loading')
    try {
      if (!source.current || state === 'failed') {
        const url = await audioSource(path)
        if (player.current !== audio) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
          return
        }
        if (source.current.startsWith('blob:')) URL.revokeObjectURL(source.current)
        source.current = url
        audio.src = url
        setTiming({ position: 0, total: recorded, seekable: false })
      } else if (audio.ended) audio.currentTime = 0
      await audio.play()
      if (player.current === audio) {
        sync()
        setState(audio.paused ? (audio.ended ? 'ended' : 'paused') : 'playing')
      }
    } catch (e) {
      if (player.current === audio)
        setState(e instanceof DOMException && e.name === 'NotAllowedError' ? 'paused' : 'failed')
    } finally {
      loading.current = false
    }
  }

  function seek(value: number) {
    const audio = player.current
    if (!audio || !timing.seekable || !Number.isFinite(value)) return
    // The browser clamps seeks to available media ranges.
    audio.currentTime = Math.max(0, Math.min(timing.total, value))
    sync()
    if (state === 'ended' && !audio.ended) setState('paused')
  }

  const progress = Math.min(100, (timing.position / timing.total) * 100)
  const totalSeconds = Math.max(1, Math.round(timing.total))
  const shownPosition = state === 'ended' ? totalSeconds : Math.min(totalSeconds, timing.position)
  const label =
    state === 'playing'
      ? 'Pause voice message'
      : state === 'loading'
        ? 'Loading voice message'
        : state === 'failed'
          ? 'Retry playback'
          : state === 'ended'
            ? 'Replay voice message'
            : state === 'paused'
              ? 'Resume voice message'
              : 'Play voice message'

  return (
    <div className="voice-player" data-testid="voice-player">
      <audio
        ref={player}
        aria-label="Voice message"
        preload="metadata"
        hidden
        onLoadedMetadata={sync}
        onDurationChange={sync}
        onTimeUpdate={sync}
        onProgress={sync}
        onSeeked={sync}
        onPlaying={() => setState('playing')}
        onPause={() => {
          sync()
          if (!player.current?.ended) setState((old) => (old === 'playing' ? 'paused' : old))
        }}
        onEnded={() => {
          sync()
          setState('ended')
        }}
        onError={() => setState('failed')}
      />
      <button
        className="voice-play"
        type="button"
        aria-label={label}
        title={label}
        disabled={state === 'loading'}
        onClick={() => void toggle()}
      >
        {state === 'playing' ? (
          <Pause size={19} fill="currentColor" />
        ) : state === 'failed' || state === 'ended' ? (
          <RotateCcw size={18} />
        ) : (
          <Play size={19} fill="currentColor" />
        )}
      </button>
      <div className="voice-timeline">
        <input
          className="voice-seek"
          type="range"
          aria-label="Voice playback position"
          aria-valuetext={clock(shownPosition) + ' of ' + clock(totalSeconds)}
          min={0}
          max={timing.total}
          step="any"
          value={Math.min(timing.position, timing.total)}
          disabled={!timing.seekable || state === 'loading' || state === 'failed'}
          style={{ '--voice-progress': progress + '%' } as CSSProperties}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
        <div className="voice-time">
          <span>{clock(shownPosition)}</span>
          <span>{clock(totalSeconds)}</span>
        </div>
        {state === 'loading' && (
          <span className="voice-status" role="status">
            Loading…
          </span>
        )}
        {state === 'failed' && (
          <span className="voice-status" role="status">
            Playback failed. Tap retry.
          </span>
        )}
      </div>
    </div>
  )
}
