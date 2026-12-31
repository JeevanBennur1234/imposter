import { Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { audioSource } from '../services/chat'

export function VoicePlayer({ path, duration }: { path: string; duration: number }) {
  const player = useRef<HTMLAudioElement>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'failed'>('idle')
  useEffect(() => {
    const audio = player.current!
    return () => {
      audio.pause()
      URL.revokeObjectURL(audio.src)
    }
  }, [])
  async function play() {
    const audio = player.current!
    setState('loading')
    try {
      URL.revokeObjectURL(audio.src)
      const url = await audioSource(path)
      if (player.current !== audio) {
        URL.revokeObjectURL(url)
        return
      }
      audio.src = url
      setState('playing')
      await audio.play()
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) setState('failed')
    }
  }
  return (
    <>
      <audio
        ref={player}
        aria-label="Voice message"
        controls
        hidden={state !== 'playing'}
        onEnded={() => setState('idle')}
        onError={() => setState('failed')}
      />
      {state !== 'playing' && (
        <button className="quiet mt-1" disabled={state === 'loading'} onClick={play}>
          <Play size={16} />
          {state === 'loading'
            ? 'Loading…'
            : state === 'failed'
              ? 'Retry playback'
              : 'Play voice'}{' '}
          · {Math.ceil(duration / 1000)}s
        </button>
      )}
    </>
  )
}
