import { Check } from 'lucide-react'
import type { GameProps } from '../types/game'

export function Voting({ room, host, busy, act }: GameProps) {
  return (
    <section className="panel text-center">
      <h1>Blind voting</h1>
      <p>Who’s the imposter? Your vote is final.</p>
      <div className="my-6 space-y-3">
        {room.players
          .filter((p) => p.id !== room.me)
          .map((p) => (
            <button
              key={p.id}
              className={p.id === room.vote ? 'primary' : 'secondary'}
              disabled={busy || !!room.vote}
              onClick={() => act({ action: 'vote', target: p.id })}
            >
              {p.name}
              {p.id === room.vote && (
                <>
                  <Check />
                  Your vote
                </>
              )}
            </button>
          ))}
      </div>
      <p aria-live="polite">
        {room.voteCount} / {room.players.length} voted
      </p>
      {host && (
        <button
          className="accent w-full mt-5"
          disabled={busy}
          onClick={() => act({ action: 'close' })}
        >
          Close voting
        </button>
      )}
    </section>
  )
}
