import { X } from 'lucide-react'
import { Chat } from './components/Chat'
import { Help } from './components/Help'
import { useGame } from './hooks/useGame'
import { Home } from './screens/Home'
import { Lobby } from './screens/Lobby'
import { Secret } from './screens/Secret'
import { Discussion } from './screens/Discussion'
import { Voting } from './screens/Voting'
import { Results } from './screens/Results'
import { formatCode } from './utils/session'
import { backend, local } from './services/game'

const screens = {
  lobby: Lobby,
  secret: Secret,
  discussion: Discussion,
  voting: Voting,
  results: Results,
}
export function App() {
  if (backend === 'invalid' || backend === 'missing')
    return (
      <main className="panel m-auto max-w-md" role="alert">
        <h1>Online setup required</h1>
        <p>
          Set the Supabase HTTPS project URL and publishable key in the build environment, then
          rebuild Imposter.
        </p>
      </main>
    )
  return <Game />
}
function Game() {
  const {
    room,
    pending,
    lastJoin,
    code,
    send,
    busy,
    offline,
    realtime,
    error,
    dismiss,
    home,
    cancelJoin,
    received,
    act,
  } = useGame()
  const Screen = room ? screens[room.phase] : null
  return (
    <div className="shell">
      <header>
        <button
          className="brand"
          aria-label="Imposter home"
          onClick={pending ? cancelJoin : home}
          disabled={!code && !pending}
        >
          <img src="/mask.svg" alt="" width="38" height="31" />
          {room ? formatCode(room.code) : pending ? formatCode(pending.code) : 'Imposter'}
        </button>
        {room && <Chat key={room.topic} room={room} />}
        <Help />
      </header>
      {error && (
        <div className="alert" role="alert">
          {error}
          <button aria-label="Dismiss" onClick={dismiss}>
            <X size={18} />
          </button>
        </div>
      )}
      {offline && (
        <div className="alert" role="status">
          Connection lost. Reconnecting…
        </div>
      )}
      {room && !offline && !local && !realtime && (
        <p className="text-center" role="status">
          Connecting to Realtime. Refreshing over HTTPS.
        </p>
      )}
      {room && room.phase !== 'lobby' && room.players.some((p) => !p.online) && (
        <p className="text-center" role="status">
          Offline ·{' '}
          {room.players
            .filter((p) => !p.online)
            .map((p) => p.name)
            .join(', ')}
        </p>
      )}
      {room && Screen ? (
        <main className="game" key={room.round + room.phase}>
          <Screen
            room={room}
            host={room.hostId === room.me}
            busy={busy}
            act={act}
            received={received}
          />
        </main>
      ) : pending ? (
        <main className="panel max-w-md m-auto text-center">
          <h1>Waiting for host</h1>
          <p className="mt-2">
            Your request to join <strong>{formatCode(pending.code)}</strong> as{' '}
            <strong>{pending.name}</strong> has been sent.
          </p>
          <p role="status" className="mt-4">
            Waiting for the room leader to approve your request…
          </p>
          <button className="secondary mt-6" disabled={busy} onClick={cancelJoin}>
            Cancel request
          </button>
        </main>
      ) : code ? (
        <main className="panel max-w-md m-auto text-center">
          <p>Reconnecting to {formatCode(code)}…</p>
          <button className="secondary mt-4" onClick={home}>
            Return home
          </button>
        </main>
      ) : (
        <Home
          send={send}
          busy={busy}
          initialName={lastJoin?.name}
          initialCode={lastJoin?.code}
        />
      )}
      <footer>
        <i />
        {local
          ? 'Local game · Use separate tabs on this device'
          : 'Online game · One screen per player'}
      </footer>
    </div>
  )
}
