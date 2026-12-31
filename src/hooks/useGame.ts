import { useCallback, useEffect, useRef, useState } from 'react'
import { useRoomSync } from './useRoomSync'
import { request } from '../services/game'
import type { Command, PendingJoin, Room, Action } from '../types/game'
import { invitedCode, saveCode, savedCode } from '../utils/session'

export function useGame() {
  const [room, setRoom] = useState<Room | null>(null)
  const [pending, setPending] = useState<PendingJoin | null>(null)
  const [lastJoin, setLastJoin] = useState<{ code: string; name: string } | null>(null)
  const [code, setCode] = useState(() => {
    const invited = invitedCode()
    const saved = savedCode()
    return invited && invited !== saved ? '' : saved
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [received, setReceived] = useState(0)
  const mutating = useRef(false)
  const version = useRef(0)
  const lastJoinRef = useRef<{ code: string; name: string } | null>(null)

  const home = useCallback(() => {
    mutating.current = false
    ++version.current
    history.replaceState(null, '', location.pathname)
    setCode('')
    setPending(null)
    setRoom(null)
    setOffline(false)
    setBusy(false)
    setError('')
  }, [])

  const send = useCallback(
    async (command: Command, background = false) => {
      if (mutating.current) return
      mutating.current = !background
      const ticket = ++version.current
      if (!background) {
        setBusy(true)
        setError('')
      }
      const started = performance.now()
      try {
        const next = await request(command)
        if (ticket !== version.current) return
        if (!next) {
          saveCode('')
          const keep = command.action === 'cancel_join' ? lastJoinRef.current : null
          home()
          lastJoinRef.current = keep
          setLastJoin(keep)
          return
        }
        if ('status' in next) {
          saveCode('')
          setOffline(false)
          setRoom(null)
          setCode('')
          const entry = { code: next.code, name: next.name }
          lastJoinRef.current = entry
          setLastJoin(entry)
          if (next.status === 'denied') {
            setPending(null)
            setError('The host declined your request to join.')
          } else {
            setPending(next)
          }
          return
        }
        saveCode(next.code)
        if (location.search) history.replaceState(null, '', location.pathname)
        setReceived((started + performance.now()) / 2)
        setOffline(false)
        setPending(null)
        lastJoinRef.current = null
        setLastJoin(null)
        setRoom(next)
        setCode(next.code)
      } catch (reason) {
        if (ticket !== version.current) return
        const message =
          reason instanceof Error ? reason.message : 'Unable to connect. Please try again.'
        // Failed invitations stay on the join screen.
        if (command.action === 'join') {
          setError(message)
          return
        }
        if (
          message.startsWith('Room not found') ||
          message.startsWith('You are no longer') ||
          message.startsWith('Room expired') ||
          message.startsWith('Session expired') ||
          (command.action === 'join_status' &&
            (message.startsWith('Game in progress') || message.startsWith('Join request expired')))
        ) {
          home()
          if (command.action !== 'create') saveCode('')
          setError(message)
        } else if (background) setOffline(true)
        else setError(message)
      } finally {
        if (!background && ticket === version.current) {
          mutating.current = false
          setBusy(false)
        }
      }
    },
    [home],
  )

  const pendingCode = pending?.status === 'pending' ? pending.code : ''
  useEffect(() => {
    if (!pendingCode) return
    let cancelled = false
    let timer: number
    let running = false
    const schedule = (delay: number) => {
      clearTimeout(timer)
      timer = window.setTimeout(poll, delay)
    }
    const poll = async () => {
      if (cancelled) return
      if (running) {
        schedule(300)
        return
      }
      running = true
      await send({ action: 'join_status', code: pendingCode }, true)
      running = false
      if (cancelled) return
      schedule(document.hidden ? 4000 : 1500)
    }
    const wake = () => schedule(80)
    schedule(1200)
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      cancelled = true
      clearTimeout(timer)
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [pendingCode, send])

  const realtime = useRoomSync(code, room, received, send)
  function act(action: Action) {
    if (room && !busy) void send({ ...action, round: room.round, code: room.code })
  }
  function cancelJoin() {
    if (pending && !busy) void send({ action: 'cancel_join', code: pending.code })
  }
  return {
    room,
    pending,
    lastJoin,
    code,
    received,
    busy,
    error,
    offline,
    realtime,
    act,
    cancelJoin,
    send,
    home,
    dismiss: () => setError(''),
  }
}
