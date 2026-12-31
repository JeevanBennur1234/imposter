import { identity } from '../utils/session'
import { z } from 'zod'
import { callLocal, local } from './game'

export const messageSchema = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
  sender: z.number().int(),
  name: z.string(),
  time: z.iso.datetime({ offset: true }),
  text: z.string().nullable(),
  duration: z.number().int().positive().max(60000).nullable(),
})
export type Message = z.infer<typeof messageSchema>
export type Draft = { id: string; text: string } | { id: string; audio: Blob; duration: number }

async function chat(command: Record<string, unknown>) {
  let data: unknown
  if (local) data = await callLocal(command, '/__chat')
  else {
    const { roomClient } = await import('./supabase')
    const response = await roomClient()
      .rpc('imposter_chat', { command })
      .abortSignal(AbortSignal.timeout(12000))
    if (response.error) throw new Error('Chat unavailable. Check your connection.')
    data = response.data
  }
  if (data && typeof data === 'object' && 'error' in data) throw new Error(String(data.error))
  return data
}

export async function listMessages(topic: string, cursor: { after?: number; before?: number }) {
  return messageSchema.array().parse(await chat({ topic, action: 'list', ...cursor }))
}

export async function audioSource(path: string) {
  if (local) {
    const res = await fetch('/__audio/' + path, {
      headers: { 'x-identity': identity() },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw new Error('Recording unavailable.')
    return URL.createObjectURL(await res.blob())
  }
  const { roomClient } = await import('./supabase')
  const { data, error } = await roomClient()
    .storage.from('imposter-voice')
    .createSignedUrl(path, 90)
  if (error) throw new Error('Recording unavailable.')
  return data.signedUrl
}

export async function publish(topic: string, draft: Draft) {
  if ('audio' in draft) {
    const { id, duration, audio } = draft
    const mime = audio.type.split(';')[0]!
    if (
      !audio.size ||
      audio.size > 2097152 ||
      !['audio/webm', 'audio/mp4', 'audio/ogg'].includes(mime)
    )
      throw new Error('Invalid recording. Use a supported format up to 2 MB.')
    const prepared = await chat({ topic, id, duration, action: 'prepare' })
    const sent = messageSchema.safeParse(prepared)
    if (sent.success) return sent.data
    if (!z.object({ uploaded: z.boolean() }).parse(prepared).uploaded) {
      const path = topic + '/' + id
      if (local) {
        const result = await fetch('/__audio/' + path, {
          method: 'PUT',
          headers: { 'x-identity': identity(), 'Content-Type': mime },
          body: audio,
          signal: AbortSignal.timeout(30000),
        })
        if (!result.ok) throw new Error('Voice upload failed.')
      } else {
        const { roomClient } = await import('./supabase')
        const { error } = await roomClient()
          .storage.from('imposter-voice')
          .upload(path, new Blob([audio], { type: mime }), {
            contentType: mime,
            cacheControl: '0',
            upsert: false,
          })
        if (error) throw new Error('Voice upload failed.')
      }
    }
    return messageSchema.parse(await chat({ topic, id, duration, action: 'send' }))
  }
  return messageSchema.parse(await chat({ topic, action: 'send', ...draft }))
}
