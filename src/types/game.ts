import { z } from 'zod'
export const categories = [
  'Mixed',
  'Food & Drink',
  'Animals',
  'Places',
  'Everyday Objects',
  'Movies & Fun',
  'Indian Culture & Festivals',
  'Indian Food',
  'College Life',
  'Technology',
  'Sports',
  'Nature & Weather',
  'Travel & Transport',
  'Science & Space',
  'Arts & Music',
  'International Topics',
  'Work & Professions',
  'Money & Business',
] as const
export const difficulties = ['Easy', 'Medium', 'Hard'] as const
export const minutes = [2, 3, 5] as const
export const imposters = [1, 2] as const
const id = z.number().int().positive()
const resultSchema = z.object({
  pair: z.tuple([z.string(), z.string()]),
  spies: z.array(id),
  ballots: z.array(z.object({ from: id, to: id })),
})
const joinRequestSchema = z.object({
  id,
  name: z.string(),
  previouslyRemoved: z.boolean(),
})
export const pendingJoinSchema = z.object({
  status: z.enum(['pending', 'denied']),
  code: z.string().regex(/^[A-Z0-9]{6}$/),
  name: z.string(),
})
export const roomSchema = z
  .object({
    code: z.string().regex(/^[A-Z0-9]{6}$/),
    round: z.number().int(),
    me: id,
    topic: z.uuid(),
    hostId: id,
    phase: z.enum(['lobby', 'secret', 'discussion', 'voting', 'results']),
    category: z.enum(categories),
    difficulty: z.enum(difficulties),
    minutes: z.literal(minutes),
    imposters: z.literal(imposters),
    players: z
      .array(z.object({ id, name: z.string(), online: z.boolean() }))
      .min(1)
      .max(12),
    readyCount: z.number(),
    ready: z.boolean(),
    voteCount: z.number(),
    vote: id.nullable(),
    word: z.string().nullable(),
    paused: z.boolean(),
    milliseconds: z.number(),
    result: resultSchema.nullable(),
    joinRequests: z.array(joinRequestSchema),
  })
  .refine(
    (r) =>
      r.players.some((p) => p.id === r.me) &&
      r.players.some((p) => p.id === r.hostId && p.online) &&
      (r.phase === 'results') === (r.result !== null) &&
      ['secret', 'discussion'].includes(r.phase) === (r.word !== null),
  )
export type Room = z.infer<typeof roomSchema>
export type Result = z.infer<typeof resultSchema>
export type JoinRequest = z.infer<typeof joinRequestSchema>
export type PendingJoin = z.infer<typeof pendingJoinSchema>
export type Settings = Pick<Room, 'category' | 'difficulty' | 'minutes' | 'imposters'>
export type Action =
  | ({ action: 'settings' } & Partial<Settings>)
  | { action: 'kick' | 'vote' | 'approve' | 'deny'; target: number }
  | {
      action:
        | 'start'
        | 'leave'
        | 'ready'
        | 'advance'
        | 'pause'
        | 'resume'
        | 'extend'
        | 'end'
        | 'close'
        | 'lobby'
        | 'again'
    }
export type Entry =
  | { action: 'create'; name: string }
  | { action: 'join'; code: string; name: string }
  | { action: 'sync' | 'join_status' | 'cancel_join'; code: string }
export type Command = Entry | (Action & { code: string; round: number })
export interface GameProps {
  room: Room
  host: boolean
  busy: boolean
  act: (action: Action) => void
}
