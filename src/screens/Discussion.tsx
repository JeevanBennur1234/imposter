import { useEffect, useState } from 'react'
import { timeLeft } from '../game/rules'
import { WordMeaning } from '../components/WordMeaning'
import type { GameProps } from '../types/game'

export function Discussion({ room, host, busy, act, received }: GameProps & { received: number }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    if (room.paused) return
    const timer = window.setInterval(() => setNow(performance.now()), 200)
    return () => clearInterval(timer)
  }, [room.paused])
  const left = room.paused
    ? room.milliseconds
    : Math.max(0, room.milliseconds - Math.max(0, now - received))
  return (
    <section className="panel text-center">
      <h1>Discussion</h1>
      <p>Describe your word without saying it. Who sounds different?</p>
      <div role="timer" className="text-sun text-6xl font-black tabular-nums my-6">
        {timeLeft(left)}
      </div>
      <progress
        className="w-full accent-sun"
        value={left}
        max={room.minutes * 60000}
        aria-label="Discussion time remaining"
      />
      {room.paused && <p>Paused</p>}
      <p className="my-6">
        Your word · <strong className="text-white">{room.word}</strong>
      </p>
      <WordMeaning word={room.word} category={room.category} collapsible />
      {host ? (
        <fieldset disabled={busy || !left}>
          <div className="flex gap-3 mb-3">
            <button
              className="secondary"
              onClick={() => act({ action: room.paused ? 'resume' : 'pause' })}
            >
              {room.paused ? 'Resume' : 'Pause'}
            </button>
            <button className="secondary" onClick={() => act({ action: 'extend' })}>
              +1 min
            </button>
          </div>
          <button className="primary" onClick={() => act({ action: 'end' })}>
            End discussion
          </button>
        </fieldset>
      ) : (
        <p>The host controls the timer.</p>
      )}
    </section>
  )
}
