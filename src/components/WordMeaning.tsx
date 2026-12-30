import { lazy, Suspense } from 'react'

const MeaningCard = lazy(() => import('./WordMeaningCard'))

export function WordMeaning(props: {
  word: string | null
  category: string
  collapsible?: boolean
}) {
  return (
    <Suspense fallback={<p role="status">Loading meaning…</p>}>
      <MeaningCard {...props} />
    </Suspense>
  )
}
