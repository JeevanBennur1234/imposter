import { useState } from 'react'
import { ArrowRight, Users, Clock3, Plus, UserRound, Hash } from 'lucide-react'
import { cleanCode, formatCode, invitedCode, clearInvite, savedCode } from '../utils/session'
import type { Entry } from '../types/game'

export function Home({ send, busy, initialName = '', initialCode = '' }: {
  send: (entry: Entry) => void
  busy: boolean
  initialName?: string
  initialCode?: string
}) {
  const [name, setName] = useState(initialName)
  const invited = invitedCode()
  const [code, setCode] = useState(() => (invited ? formatCode(invited) : initialCode ? formatCode(initialCode) : ''))
  const [validation, setValidation] = useState('')
  const previous = invited ? '' : savedCode()
  function play(join: boolean) {
    if (busy) return
    const clean = name.trim()
    if (!clean) return setValidation('Enter your display name.')
    const value = invited || cleanCode(code)
    if (join && !/^[A-Z0-9]{6}$/.test(value))
      return setValidation('Enter a six-character room code.')
    setValidation('')
    send(join ? { action: 'join', code: value, name: clean } : { action: 'create', name: clean })
  }
  return (
    <main className="home">
      <section className="poster">
        <img src="/cards.svg" alt="" width="480" height="264" />
        <h1>Imposter</h1>
        <div className="tag">Who’s lying?</div>
        <p className="pitch">One word. One liar. Find them.</p>
        <div className="flex justify-center items-center gap-4 max-[380px]:gap-2 text-sm max-[380px]:text-xs font-semibold text-mist">
          <span className="inline-flex gap-2 max-[380px]:gap-1 items-center">
            <Users size={17} />
            3–12 players
          </span>
          <span aria-hidden="true">•</span>
          <span className="inline-flex gap-2 max-[380px]:gap-1 items-center">
            <Clock3 size={16} />
            2–5 min discussion
          </span>
        </div>
      </section>
      <form
        className="panel start"
        onSubmit={(e) => {
          e.preventDefault()
          play(Boolean(invited || code))
        }}
      >
        <h2>{invited ? 'Join your friends' : 'Let’s play'}</h2>
        <p className="mb-6">
          {invited
            ? 'You have been invited to a room. Enter your name to join it.'
            : 'Start a new room or join your friends.'}
        </p>
        <label htmlFor="name">Display name</label>
        <div className="field">
          <UserRound />
          <input
            id="name"
            autoComplete="nickname"
            value={name}
            maxLength={16}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name"
          />
        </div>
        {!invited && (
          <>
            <button
              className="primary mt-4"
              disabled={busy}
              type="button"
              onClick={() => play(false)}
            >
              <Plus />
              Create room
            </button>
            <div className="divider">or join a room</div>
          </>
        )}
        {invited && <div className="mt-4" />}
        <label htmlFor="code">Room code</label>
        <div className="flex gap-3">
          <div className="field min-w-0 flex-1">
            <Hash />
            <input
              id="code"
              spellCheck={false}
              value={invited ? formatCode(invited) : code}
              readOnly={Boolean(invited)}
              maxLength={7}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ABC-123"
            />
          </div>
          {!invited && (
            <button className="accent" disabled={busy} type="button" onClick={() => play(true)}>
              Join <ArrowRight size={19} />
            </button>
          )}
        </div>
        {invited ? (
          <>
            <button className="primary mt-4" type="submit" disabled={busy}>
              Join room <ArrowRight size={19} />
            </button>
            <button
              className="quiet mt-4 mx-auto"
              type="button"
              disabled={busy}
              onClick={() => {
                clearInvite()
                setCode('')
                setValidation('')
              }}
            >
              Back to home
            </button>
          </>
        ) : (
          <button type="submit" disabled={busy} hidden>
            Play
          </button>
        )}
        {validation && (
          <p role="alert" className="mt-4 text-rose-200">
            {validation}
          </p>
        )}
        {previous && (
          <button
            disabled={busy}
            className="secondary mt-5"
            type="button"
            onClick={() => send({ action: 'sync', code: previous })}
          >
            Resume {formatCode(previous)}
          </button>
        )}
      </form>
    </main>
  )
}
