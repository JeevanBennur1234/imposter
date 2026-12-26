import type { Result } from '../types/game'

// Map insertion order keeps the prototype's tie-break (first recipient to receive a vote).
export function outcome({ ballots, spies }: Result) {
  const counts = new Map<number, number>()
  for (const { to } of ballots) counts.set(to, (counts.get(to) ?? 0) + 1)
  const [top, votes] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [null, 0]
  return { top, votes, caught: top !== null && spies.includes(top) }
}
export function timeLeft(milliseconds: number) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1000)
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
