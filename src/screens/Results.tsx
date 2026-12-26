import { ArrowRight } from 'lucide-react'
import { outcome } from '../game/rules'
import type { GameProps } from '../types/game'

export function Results({ room, host, busy, act }: GameProps) {
  const result = room.result
  if (!result) throw new Error('Missing results')
  const name = (id: number | undefined | null) => room.players.find((p) => p.id === id)?.name ?? '—'
  const { caught, top, votes } = outcome(result)
  return (
    <section className="panel">
      {caught && (
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 40 }, (_, i) => (
            <i
              key={i}
              style={{ left: ((i * 37) % 100) + '%', animationDelay: ((i * 23) % 17) / 10 + 's' }}
            />
          ))}
        </div>
      )}
      <h1 className="text-sun">
        {caught ? 'Group wins!' : room.imposters === 2 ? 'Imposters win!' : 'Imposter wins!'}
      </h1>
      <p>
        Most votes · {name(top)} ({votes})
      </p>
      <div className="ticket my-5 text-center flex-col">
        <p>Imposter{room.imposters === 2 ? 's' : ''}</p>
        <strong className="text-xl break-all">{result.spies.map(name).join(', ')}</strong>
        <div className="flex gap-6">
          <div>
            <p>Majority word</p>
            {result.pair[0]}
          </div>
          <div>
            <p>Imposter word</p>
            {result.pair[1]}
          </div>
        </div>
      </div>
      <h2>Vote breakdown</h2>
      <ul className="mb-5">
        {room.players.map((p) => (
          <li className="row break-all" key={p.id}>
            {p.name}
            <ArrowRight className="text-mist mx-auto shrink-0" size={16} />
            {name(result.ballots.find((b) => b.from === p.id)?.to)}
          </li>
        ))}
      </ul>
      {host ? (
        <>
          <button className="primary" disabled={busy} onClick={() => act({ action: 'again' })}>
            New round
          </button>
          <button
            className="secondary mt-3"
            disabled={busy}
            onClick={() => act({ action: 'lobby' })}
          >
            Back to lobby
          </button>
        </>
      ) : (
        <p>Waiting for the host to continue.</p>
      )}
    </section>
  )
}
