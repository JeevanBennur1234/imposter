import { BookOpen } from 'lucide-react'
import { getWordMeaning } from '../game/meaning'

export default function WordMeaningCard({
  word,
  category,
  collapsible = false,
}: {
  word: string | null
  category: string
  collapsible?: boolean
}) {
  const meaning = getWordMeaning(word, category)
  if (!meaning) return null

  const content = (
    <div className="meaning-copy" data-testid="word-meaning">
      <p>{meaning[0]}</p>
      <p>{meaning[1]}</p>
    </div>
  )

  if (collapsible) {
    return (
      <details className="meaning-card meaning-details">
        <summary>
          <BookOpen size={17} aria-hidden="true" /> Show meaning
        </summary>
        {content}
      </details>
    )
  }

  return (
    <div className="meaning-card">
      <div className="meaning-label">
        <BookOpen size={17} aria-hidden="true" /> Meaning
      </div>
      {content}
    </div>
  )
}
