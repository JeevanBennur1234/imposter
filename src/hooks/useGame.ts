import { useCallback, useRef, useState } from 'react'
import { useRoomSync } from './useRoomSync'
import { request } from '../services/game'
import type { Command, Room, Action } from '../types/game'
import { invitedCode, saveCode, savedCode } from '../utils/session'

export function useGame() {
  const [room, setRoom] = useState<Room | null>(null)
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

  const home = useCallback(() => {
    mutating.current = false
    ++version.current
    history.replaceState(null, '', location.pathname)
    setCode('')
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
          home()
          return
        }
        saveCode(next.code)
        if (location.search) history.replaceState(null, '', location.pathname)
        setReceived((started + performance.now()) / 2)
        setOffline(false)
        setRoom(next)
        setCode(next.code)
      } catch (reason) {
        if (ticket !== version.current) return
        const message =
          reason instanceof Error ? reason.message : 'Unable to connect. Please try again.'
        // A failed invitation must stay on its join screen. Never fall back
        // to making a new room or resuming a different saved room.
        if (command.action === 'join') {
          setError(message)
          return
        }
        if (
          message.startsWith('Room not found') ||
          message.startsWith('You are no longer') ||
          message.startsWith('Room expired') ||
          message.startsWith('Session expired')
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

  const realtime = useRoomSync(code, room, received, send)
  function act(action: Action) {
    if (room && !busy) void send({ ...action, round: room.round, code: room.code })
  }
  return {
    room,
    code,
    received,
    busy,
    error,
    offline,
    realtime,
    act,
    send,
    home,
    dismiss: () => setError(''),
  }
}
