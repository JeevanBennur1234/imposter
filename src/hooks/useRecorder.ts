import { useEffect, useRef, useState } from 'react'
import type { Draft } from '../services/chat'

export function recordingFormat() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(
    (type) => MediaRecorder.isTypeSupported(type),
  )
}

interface Session {
  recorder?: MediaRecorder
  stream?: MediaStream
  tick?: number
  deadline?: number
  elapsed?: number
  started?: number
}

function release(s: Session) {
  clearInterval(s.tick)
  clearTimeout(s.deadline)
  try {
    if (s.recorder?.state === 'recording') s.recorder.stop()
  } finally {
    s.stream?.getTracks().forEach((track) => track.stop())
  }
}

export function useRecorder() {
  const current = useRef<Session | null>(null)
  const [state, setState] = useState<'idle' | 'asking' | 'recording' | 'stopping' | 'ready'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const [clip, setClip] = useState<Draft | null>(null)

  function cancel() {
    const s = current.current
    current.current = null
    if (s) release(s)
    setState('idle')
    setClip(null)
    setError('')
  }
  useEffect(
    () => () => {
      const s = current.current
      current.current = null
      if (s) release(s)
    },
    [],
  )

  function stop() {
    const s = current.current
    if (!s?.recorder || s.started === undefined || s.elapsed !== undefined) return
    s.elapsed = Math.max(1, Math.min(60000, Math.round(performance.now() - s.started)))
    setState('stopping')
    release(s)
  }

  async function start() {
    const mimeType = recordingFormat()
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      setError('Voice recording needs a supported browser on HTTPS or localhost.')
      return
    }
    const s: Session = {}
    current.current = s
    setError('')
    setState('asking')
    function fail(message: string) {
      if (current.current !== s) return
      cancel()
      setError(message)
    }
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (current.current !== s) {
        release(s)
        return
      }
      const recorder = new MediaRecorder(s.stream, { mimeType, audioBitsPerSecond: 48000 })
      s.recorder = recorder
      const parts: Blob[] = []
      let size = 0
      recorder.ondataavailable = (e) => {
        if (current.current !== s) return
        size += e.data.size
        if (size > 2097152) fail('Recording exceeds 2 MB. Try a shorter message.')
        else if (e.data.size) parts.push(e.data)
      }
      recorder.onerror = () => fail('Recording interrupted. Try again.')
      recorder.onstop = () => {
        if (current.current !== s) return
        if (!size || !s.elapsed) {
          fail('No recording saved. Try again.')
          return
        }
        current.current = null
        release(s)
        setClip({
          id: crypto.randomUUID(),
          audio: new Blob(parts, { type: mimeType }),
          duration: s.elapsed,
        })
        setSeconds(Math.ceil(s.elapsed / 1000))
        setState('ready')
      }
      recorder.start(500)
      s.started = performance.now()
      setSeconds(0)
      setState('recording')
      s.tick = window.setInterval(
        () => setSeconds(Math.min(60, Math.floor((performance.now() - s.started!) / 1000))),
        250,
      )
      s.deadline = window.setTimeout(stop, 60000)
    } catch (e) {
      fail(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone access denied. Allow it in your browser settings and try again.'
          : 'Microphone unavailable. Check your device and browser permissions.',
      )
    }
  }
  return { start, stop, cancel, clip, state, error, seconds }
}
