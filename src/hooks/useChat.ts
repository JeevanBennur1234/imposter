import { useEffect, useRef, useState } from 'react'
import { listMessages, publish, type Draft, type Message } from '../services/chat'
import { local } from '../services/game'

interface Pending {
  draft: Draft
  error?: string
}

function merge(previous: Message[], page: Message[]) {
  const messages = new Map(previous.map((m) => [m.id, m]))
  for (const message of page) messages.set(message.id, message)
  return [...messages.values()].sort((a, b) => a.revision - b.revision)
}

// This hook lives for one topic, across all phases and panel open/close cycles.
export function useChat(topic: string, me: number) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [pending, setPending] = useState<Pending[]>([])
  const [offline, setOffline] = useState(false)
  const [loading, setLoading] = useState(false)
  const [olderError, setOlderError] = useState(false)
  const key = 'imposter.chat.' + topic + '.' + me
  const [seen, setSeen] = useState(() => Number(sessionStorage.getItem(key)))
  const latest = messages.at(-1)?.revision ?? 0
  const unread = open ? 0 : messages.filter((m) => m.revision > seen && m.sender !== me).length
  const wake = useRef(() => {})
  function toggle() {
    if (open) setSeen(latest)
    setOpen(!open)
  }
  useEffect(() => {
    if (open && latest) sessionStorage.setItem(key, String(latest))
  }, [open, key, latest])

  useEffect(() => {
    let closed = false,
      running = false,
      queued = false,
      ready = false
    let stop: (() => void) | undefined
    let timer: number
    // Only list results advance this cursor. A send response may jump over
    // messages from other players that have not arrived on this client yet.
    let after: number | undefined
    function schedule(delay: number) {
      clearTimeout(timer)
      if (!closed) timer = window.setTimeout(refresh, delay)
    }
    async function refresh() {
      if (running) {
        queued = true
        return
      }
      running = true
      try {
        const page = await listMessages(topic, { after })
        if (closed) return
        setOffline(false)
        if (page.length) {
          if (after !== undefined && page.length === 50) queued = true
          after = page.at(-1)!.revision
          setMessages((old) => merge(old, page))
          setPending((old) => old.filter((p) => !page.some((m) => m.id === p.draft.id)))
        } else after ??= 0
      } catch {
        if (!closed) setOffline(true)
      } finally {
        running = false
        schedule(queued ? 120 : ready ? 15000 : document.hidden ? 6000 : 2000)
        queued = false
      }
    }
    const request = () => {
      if (running) queued = true
      else schedule(100)
    }
    wake.current = request
    schedule(0)
    window.addEventListener('online', request)
    document.addEventListener('visibilitychange', request)
    if (!local)
      void import('../services/supabase')
        .then(({ watchRoom }) => {
          if (!closed)
            stop = watchRoom(
              topic,
              request,
              (value) => {
                ready = value
                request()
              },
              true,
            )
        })
        .catch(() => {
          ready = false
        })
    return () => {
      closed = true
      clearTimeout(timer)
      stop?.()
      window.removeEventListener('online', request)
      document.removeEventListener('visibilitychange', request)
    }
  }, [topic])

  async function older() {
    setLoading(true)
    try {
      const page = await listMessages(topic, { before: messages[0]?.revision })
      setMessages((old) => merge(old, page))
      setOlderError(false)
    } catch {
      setOlderError(true)
    } finally {
      setLoading(false)
    }
  }
  function dismiss(id: string) {
    setPending((old) => old.filter((p) => p.draft.id !== id))
  }
  async function send(draft: Draft) {
    setPending((old) => [...old.filter((p) => p.draft.id !== draft.id), { draft }])
    try {
      const sent = await publish(topic, draft)
      setMessages((old) => merge(old, [sent]))
      dismiss(draft.id)
      wake.current()
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Could not send.'
      setPending((old) => old.map((p) => (p.draft.id === draft.id ? { draft, error } : p)))
    }
  }
  return {
    open,
    toggle,
    unread,
    messages,
    pending,
    offline,
    send,
    dismiss,
    older,
    loading,
    olderError,
  }
}
