import { useState } from 'react'
import { Copy, Crown, Link, UserMinus, LogOut } from 'lucide-react'
import { Choices } from '../components/Choices'
import { categories, difficulties, imposters, minutes, type GameProps } from '../types/game'
import { formatCode, invite } from '../utils/session'

export function Lobby({ room, host, busy, act }: GameProps) {
  const [notice, setNotice] = useState('')
  const count = room.players.length
  const code = formatCode(room.code)
  async function copy(link: boolean) {
    const text = link ? invite(room.code) : code
    try {
      await navigator.clipboard.writeText(text)
      setNotice(link ? 'Invite link copied' : 'Code copied')
    } catch {
      setNotice('Copy manually — ' + text)
    }
  }
  return (
    <>
      <section className="panel">
        <h1>Room lobby</h1>
        <p className="mb-4">Share this code with your friends.</p>
        <div className="ticket">
          <b className="tracking-[.12em] text-3xl sm:text-4xl text-sun">{code}</b>
          <button title="Copy code" aria-label="Copy code" onClick={() => copy(false)}>
            <Copy size={20} />
          </button>
        </div>
        <button className="secondary mt-3" onClick={() => copy(true)}>
          <Link size={17} />
          Copy invite link
        </button>
        <p role="status" className="text-center break-all">
          {notice}
        </p>
        {host && room.joinRequests.length > 0 && (
          <div className="mt-6" aria-live="polite">
            <h2>
              Join requests <small>{room.joinRequests.length}</small>
            </h2>
            <ul>
              {room.joinRequests.map((req) => (
                <li key={req.id} className="row flex-wrap gap-2">
                  <b className="number">{req.name.slice(0, 1).toUpperCase()}</b>
                  <div className="min-w-0 flex-1">
                    <strong className="break-all block">{req.name}</strong>
                    {req.previouslyRemoved && (
                      <small className="text-rose-200">Removed earlier</small>
                    )}
                  </div>
                  <div className="flex gap-2 ml-auto">
                    <button
                      className="chip text-emerald-200 border-emerald-400/50 bg-emerald-950/60"
                      aria-label={'Approve ' + req.name}
                      disabled={busy || count >= 12}
                      onClick={() => act({ action: 'approve', target: req.id })}
                    >
                      Approve
                    </button>
                    <button
                      className="chip text-rose-200 border-rose-400/50 bg-rose-950/60"
                      aria-label={'Deny ' + req.name}
                      disabled={busy}
                      onClick={() => act({ action: 'deny', target: req.id })}
                    >
                      Deny
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <h2 className="mt-6">
          Players <small>{count}/12</small>
        </h2>
        <ul>
          {room.players.map((player) => (
            <li key={player.id} className="row">
              <b className="number">{player.name.slice(0, 1).toUpperCase()}</b>
              <strong className="break-all">{player.name}</strong>
              {player.id === room.me && <small>You</small>}
              {!player.online && <small>Offline</small>}
              {player.id === room.hostId ? (
                <Crown className="ml-auto text-sun" aria-label="Host" size={19} />
              ) : (
                host && (
                  <button
                    className="ml-auto text-mist"
                    aria-label={'Kick ' + player.name}
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          'Remove ' +
                            player.name +
                            ' from the room? They will need your approval to rejoin.',
                        )
                      )
                        act({ action: 'kick', target: player.id })
                    }}
                  >
                    <UserMinus size={18} />
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2 className="mb-5">Game settings</h2>
        {host ? (
          <fieldset disabled={busy} className="space-y-5">
            <Choices
              title="Imposters"
              values={imposters}
              current={room.imposters}
              onChange={(imposters) => act({ action: 'settings', imposters })}
              disabled={(v) => v === 2 && count < 6}
              label={(v) =>
                v === 1 ? '1 imposter' : count < 6 ? '2 imposters (need 6+)' : '2 imposters'
              }
            />
            <Choices
              title="Category"
              values={categories}
              current={room.category}
              onChange={(category) => act({ action: 'settings', category })}
            />
            <Choices
              title="Difficulty"
              values={difficulties}
              current={room.difficulty}
              onChange={(difficulty) => act({ action: 'settings', difficulty })}
            />
            <p className="text-sm text-mist">
              Words used in the last 250 rounds by the room creator are excluded. Choose Mixed for
              the widest word variety.
            </p>
            <Choices
              title="Discussion timer"
              values={minutes}
              current={room.minutes}
              onChange={(minutes) => act({ action: 'settings', minutes })}
              label={(v) => v + ' min'}
            />
            <button
              disabled={count < 3 || room.players.some((p) => !p.online)}
              className="primary"
              onClick={() => act({ action: 'start' })}
            >
              Start game
              {room.players.some((p) => !p.online)
                ? ' · Waiting for players'
                : count < 3
                  ? ' · Need ' + (3 - count) + ' more'
                  : ''}
            </button>
          </fieldset>
        ) : (
          <>
            <p>
              {room.imposters} imposter{room.imposters === 2 ? 's' : ''} · {room.category} ·{' '}
              {room.difficulty} · {room.minutes} min
            </p>
            <p className="mt-3">Waiting for the host to start.</p>
          </>
        )}
        <button
          disabled={busy}
          className="quiet mt-4 mx-auto"
          onClick={() => act({ action: 'leave' })}
        >
          <LogOut size={16} />
          Leave room
        </button>
      </section>
    </>
  )
}
