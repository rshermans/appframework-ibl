'use client'

import type { ComparisonResult } from '@/types/research-workflow'

/** The per-question analysis behind the recommendation, so the learner can disagree with it. */
export default function ComparisonDetails({ result, pt }: { result: ComparisonResult; pt: boolean }) {
  if (!result.comparisons.length) return null

  const list = (title: string, items: string[] | undefined) =>
    items?.length ? (
      <div>
        <p className="text-xs font-semibold text-[var(--on_surface_variant)]">{title}</p>
        <ul className="list-disc pl-4">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    ) : null

  return (
    <section aria-labelledby="comparison-details" className="space-y-3">
      <h3 id="comparison-details" className="text-sm font-semibold text-[var(--on_surface)]">
        {pt ? 'Comparação pergunta a pergunta' : 'Question-by-question comparison'}
        <span className="ml-2 text-xs font-normal text-[var(--on_surface_variant)]">
          {result.mode === 'advanced' ? (pt ? 'análise avançada' : 'advanced analysis') : (pt ? 'análise rápida' : 'quick analysis')}
        </span>
      </h3>
      <p className="text-xs text-[var(--on_surface_variant)]">
        {pt
          ? 'A pontuação (1 a 5) é uma opinião da IA. Leia os pontos fracos antes de aceitar a recomendação.'
          : 'The score (1 to 5) is the AI’s opinion. Read the weaknesses before accepting the recommendation.'}
      </p>
      {result.comparisons.map((entry) => (
        <article key={entry.question} className="space-y-2 rounded-[var(--radius-md)] border border-[var(--outline_variant)] bg-[var(--surface_container_lowest)] p-3 text-sm">
          <p className="font-semibold text-[var(--on_surface)]">{entry.question}</p>
          <p className="text-xs text-[var(--on_surface_variant)]">
            {pt ? 'Pontuação' : 'Score'}: {entry.score ?? '—'}/5
            {entry.epistemicType ? ` · ${pt ? 'Tipo' : 'Type'}: ${entry.epistemicType}` : ''}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {list(pt ? 'Pontos fortes' : 'Strengths', entry.strengths)}
            {list(pt ? 'Pontos fracos' : 'Weaknesses', entry.weaknesses)}
          </div>
          {list(pt ? 'Riscos' : 'Risks', entry.risks)}
          {entry.feasibility && (
            <p className="text-xs">
              <span className="font-semibold">{pt ? 'Viabilidade em 3 a 6 semanas' : 'Feasibility in 3 to 6 weeks'}:</span> {entry.feasibility}
            </p>
          )}
        </article>
      ))}
    </section>
  )
}
