import { VoicePlayer } from './VoicePlayer'
import { useRecorder } from '../hooks/useRecorder'
import { MessageCircle, Send, X, Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useChat } from '../hooks/useChat'
import type { Room } from '../types/game'
import './chat.css'

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
export function Chat({ room }: { room: Room }) {
  const voice = useRecorder()
  const chat = useChat(room.topic, room.me)
  const [text, setText] = useState('')
  const toggle = useRef<HTMLButtonElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const last = chat.messages.at(-1)?.id
  const nearEnd = useRef(true)
  useEffect(() => {
    if (chat.open) {
      close.current?.focus({ preventScroll: true })
      nearEnd.current = true
    }
  }, [chat.open])
  useEffect(() => {
    if (chat.open && log.current && nearEnd.current)
      log.current.scrollTop = log.current.scrollHeight
  }, [chat.open, last, chat.pending])
  function hide() {
    chat.toggle()
    toggle.current?.focus({ preventScroll: true })
  }
  return (
    <>
      <button
        className="quiet chat-toggle"
        ref={toggle}
        aria-expanded={chat.open}
        aria-controls="chat"
        onClick={chat.toggle}
      >
        {voice.state === 'recording' ? (
          <Mic size={18} className="text-rose-300" />
        ) : (
          <MessageCircle size={18} />
        )}
        Chat
        {chat.unread > 0 && (
          <b aria-live="polite">
            {chat.unread > 99 ? '99+' : chat.unread}
            <span className="sr-only"> unread</span>
          </b>
        )}
      </button>
      {chat.open && (
        <aside
          id="chat"
          className="panel chat"
          aria-labelledby="chat-title"
          onKeyDown={(e) => {
            if (e.key === 'Escape') hide()
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="chat-title">Room chat</h2>
            <button ref={close} className="chat-icon" aria-label="Close chat" onClick={hide}>
              <X size={20} />
            </button>
          </div>
          {chat.offline && <p role="status">Chat disconnected. Retrying…</p>}
          <div
            className="chat-log"
            ref={log}
            tabIndex={0}
            aria-label="Messages"
            role="log"
            onScroll={(e) => {
              const el = e.currentTarget
              nearEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
            }}
          >
            {(chat.messages[0]?.revision ?? 1) > 1 && (
              <button className="quiet mx-auto" disabled={chat.loading} onClick={chat.older}>
                {chat.olderError ? 'Retry loading earlier messages' : 'Earlier messages'}
              </button>
            )}
            {!chat.messages.length && !chat.pending.length && (
              <div className="chat-empty">
                <MessageCircle className="mx-auto mb-2" size={32} />
                <strong>Say hello to your room</strong>
                <p>Share a clue. Keep your word secret!</p>
              </div>
            )}
            {chat.messages.map((m) => (
              <article key={m.id} className={m.sender === room.me ? 'mine' : ''}>
                <div>
                  <strong>{m.name}</strong>{' '}
                  <time dateTime={m.time}>{clock.format(new Date(m.time))}</time>
                </div>
                {m.duration ? (
                  <VoicePlayer path={room.topic + '/' + m.id} duration={m.duration} />
                ) : (
                  m.text
                )}
              </article>
            ))}
            {chat.pending.map(({ draft, error }) => (
              <article key={draft.id} className="mine">
                {'text' in draft ? draft.text : 'Voice message'}
                {error ? (
                  <div role="alert">
                    Failed · {error}
                    <div className="flex gap-2 mt-2">
                      <button className="chip" onClick={() => chat.send(draft)}>
                        Retry
                      </button>
                      <button className="chip" onClick={() => chat.dismiss(draft.id)}>
                        Dismiss
                      </button>
                    </div>
                  </div>
                ) : (
                  <div role="status">Sending…</div>
                )}
              </article>
            ))}
          </div>
          {voice.error && <p role="alert">{voice.error}</p>}
          {voice.state !== 'idle' ? (
            <div className="flex items-center gap-2">
              <button className="chip" onClick={voice.cancel}>
                Cancel
              </button>
              <span className="flex-1 text-sm font-bold tabular-nums" role="timer">
                {voice.state === 'asking'
                  ? 'Allow microphone…'
                  : (voice.state === 'ready' ? 'Ready · ' : '● ') + voice.seconds + ' / 60s'}
              </span>
              {voice.state === 'recording' && (
                <button className="chat-icon" aria-label="Stop recording" onClick={voice.stop}>
                  <Square size={16} />
                </button>
              )}
              {voice.clip && (
                <button
                  className="chat-icon send"
                  aria-label="Send voice message"
                  onClick={() => {
                    nearEnd.current = true
                    void chat.send(voice.clip!)
                    voice.cancel()
                  }}
                >
                  <Send size={19} />
                </button>
              )}
            </div>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!text.trim()) return
                nearEnd.current = true
                void chat.send({ id: crypto.randomUUID(), text })
                setText('')
              }}
            >
              <div className="field flex-1 min-w-0">
                <input
                  aria-label="Message"
                  placeholder="Write a message…"
                  value={text}
                  onChange={(e) => setText(Array.from(e.target.value).slice(0, 500).join(''))}
                />
              </div>
              <button
                type="button"
                className="chat-icon"
                aria-label="Record voice message"
                onClick={voice.start}
              >
                <Mic size={19} />
              </button>
              <button className="chat-icon send" aria-label="Send message" disabled={!text.trim()}>
                <Send size={19} />
              </button>
            </form>
          )}
        </aside>
      )}
    </>
  )
}
