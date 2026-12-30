import { categoryMeanings, meanings, type Meaning } from './wordMeanings'

/** Lookup only the current player's assigned word. Never accept a word pair. */
export function getWordMeaning(word: string | null, category = 'Mixed'): Meaning | undefined {
  if (!word) return undefined
  const key = word.normalize('NFC').trim().toLowerCase()
  if (!Object.hasOwn(meanings, key)) return undefined
  const variants = Object.hasOwn(categoryMeanings, key) ? categoryMeanings[key] : undefined
  return variants && Object.hasOwn(variants, category) ? variants[category] : meanings[key]
}
