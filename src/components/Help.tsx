import { CircleHelp, X } from 'lucide-react'
import { useRef } from 'react'

const steps = [
  [
    'Gather your group',
    'One player creates a room. Everyone else enters the code and waits for the host to approve them. You need 3–12 players.',
  ],
  [
    'Peek at your word',
    'Most players get the same word. One or two imposters get a similar word. Read the short meaning if you need it. Even the imposters have to figure out which side they’re on.',
  ],
  [
    'Trade clues',
    'Take turns describing your word out loud without saying it. Listen for a clue that doesn’t quite fit.',
  ],
  [
    'Vote in secret',
    'Pick one other player. Catch an imposter with the most votes and the group wins. A tie goes to whoever received a vote first.',
  ],
]
export function Help() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button className="quiet" onClick={() => dialog.current?.showModal()}>
        <CircleHelp size={18} />
        How to play
      </button>
      <dialog ref={dialog} className="panel m-auto w-[min(92%,460px)]" aria-labelledby="guide">
        <div className="flex justify-between items-center">
          <h2 id="guide">How to play</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <ol className="space-y-5 my-6">
          {steps.map(([title, description], i) => (
            <li className="flex gap-4" key={title}>
              <b className="number">{i + 1}</b>
              <div>
                <strong>{title}</strong>
                <p>{description}</p>
              </div>
            </li>
          ))}
        </ol>
        <button className="primary" onClick={() => dialog.current?.close()}>
          Got it
        </button>
      </dialog>
    </>
  )
}
