import { useEffect, useRef, useState } from 'react'
import { local } from '../services/game'
import type { Command, Room } from '../types/game'

export function useRoomSync(
  code: string,
  room: Room | null,
  received: number,
  send: (command: Command, background: boolean) => Promise<void>,
) {
  const topic = room?.topic
  const [subscribed, setSubscribed] = useState('')
  const realtime = !!topic && subscribed === topic
  const wake = useRef<() => void>(() => {})
  useEffect(() => {
    if (!code) return
    let cancelled = false
    let timer: number
    let running = false
    let queued = false
    const schedule = (delay: number) => {
      clearTimeout(timer)
      timer = window.setTimeout(refresh, delay)
    }
    const refresh = async () => {
      if (cancelled) return
      if (running) {
        queued = true
        return
      }
      running = true
      await send({ action: 'sync', code }, true)
      running = false
      if (cancelled) return
      // Heartbeat also repairs missed events, subscription outages and suspended tabs.
      const delay = realtime ? 10000 : document.hidden ? 5000 : 1500
      schedule(queued ? 100 : delay)
      queued = false
    }
    const request = () => schedule(80)
    wake.current = request
    schedule(topic ? 1500 : 0)
    window.addEventListener('online', request)
    document.addEventListener('visibilitychange', request)
    return () => {
      cancelled = true
      clearTimeout(timer)
      window.removeEventListener('online', request)
      document.removeEventListener('visibilitychange', request)
    }
  }, [code, topic, send, realtime])

  useEffect(() => {
    if (local || !topic) return
    let cancelled = false
    let stop: (() => void) | undefined
    void import('../services/supabase')
      .then(({ watchRoom }) => {
        if (!cancelled)
          stop = watchRoom(
            topic,
            () => wake.current(),
            (ready) => setSubscribed(ready ? topic : ''),
          )
      })
      .catch(() => {
        if (!cancelled) setSubscribed('')
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [topic])

  const untilVote = room?.phase === 'discussion' && !room.paused ? room.milliseconds : undefined
  useEffect(() => {
    if (untilVote === undefined) return
    const timer = window.setTimeout(
      () => wake.current(),
      Math.max(0, received + untilVote - performance.now()),
    )
    return () => clearTimeout(timer)
  }, [received, untilVote])

  return realtime
}
