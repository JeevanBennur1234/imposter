import { useState } from 'react'
import { Eye, EyeOff, Check } from 'lucide-react'
import { WordMeaning } from '../components/WordMeaning'
import type { GameProps } from '../types/game'

export function Secret({ room, host, busy, act }: GameProps) {
  const [visible, setVisible] = useState(false)
  return (
    <section className="panel text-center">
      <h1>Your secret word</h1>
      <p>Keep your screen to yourself.</p>
      <button className="word" aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? (
          <>
            <EyeOff />
            <b>{room.word}</b>
            <span>Tap to hide</span>
          </>
        ) : (
          <>
            <Eye />
            <b>Tap to reveal</b>
            <span>Only you can see this</span>
          </>
        )}
      </button>
      {visible && <WordMeaning word={room.word} category={room.category} />}
      <p aria-live="polite">
        {room.readyCount} / {room.players.length} ready
      </p>
      <button
        className="primary mt-4"
        disabled={busy || room.ready}
        onClick={() => {
          setVisible(false)
          act({ action: 'ready' })
        }}
      >
        {room.ready ? (
          <>
            <Check />
            Waiting for others
          </>
        ) : (
          'I’m ready'
        )}
      </button>
      {host && (
        <button
          className="secondary mt-3"
          disabled={busy}
          onClick={() => act({ action: 'advance' })}
        >
          Start discussion now
        </button>
      )}
    </section>
  )
}
