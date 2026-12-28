'use client'

import { useMemo, useState } from 'react'
import { useWizardStore } from '@/store/wizardStore'
import { useI18n } from '@/components/I18nProvider'
import StepHeader from '@/components/StepHeader'
import { buildKnowledgeMap, knowledgeMapToMarkdown } from '@/lib/knowledgeMap'
import type { KnowledgeCard } from '@/types/research-workflow'

interface Props {
  onBack: () => void
}

const CARD_FIELDS: Array<{ key: keyof KnowledgeCard; pt: string; en: string; hintPt: string; hintEn: string }> = [
  { key: 'when', pt: 'Quando usar', en: 'When to use', hintPt: 'Ex.: ao preparar uma aula sobre este tema', hintEn: 'E.g. when preparing a class on this topic' },
  { key: 'steps', pt: 'Passos', en: 'Steps', hintPt: 'O que fazer, por ordem', hintEn: 'What to do, in order' },
  { key: 'limits', pt: 'Limites', en: 'Limits', hintPt: 'O que não se pode concluir', hintEn: 'What cannot be concluded' },
  { key: 'verify', pt: 'Como verificar', en: 'How to verify', hintPt: 'Como confirmar na fonte', hintEn: 'How to check against the source' },
]

const box = 'rounded-[var(--radius-md)] border-2 p-3 text-sm bg-[var(--surface_container_lowest)] text-[var(--on_surface)]'
const plain = 'border-[var(--outline_variant)]'
const linked = 'border-green-700'
const tentative = 'border-dashed border-amber-700'

export default function StepKnowledgeMap({ onBack }: Props) {
  const { locale } = useI18n()
  const pt = locale === 'pt-PT'
  const {
    topic, finalResearchQuestion, evidenceRecords, knowledgeStructure, explanationDraft, extensionPlan,
    multimodalOutputs, knowledgeCard, conceptDecisions, setKnowledgeCard, setConceptDecision,
  } = useWizardStore()

  const map = useMemo(
    () => buildKnowledgeMap({ evidenceRecords, knowledgeStructure, explanationDraft, extensionPlan, outputs: multimodalOutputs, pt }),
    [evidenceRecords, knowledgeStructure, explanationDraft, extensionPlan, multimodalOutputs, pt]
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const claim = map.claims.find((c) => c.id === selectedId) ?? map.claims[0]
  const source = map.sources.find((s) => s.id === claim?.sourceId)

  const download = () => {
    const markdown = knowledgeMapToMarkdown(map, knowledgeCard, conceptDecisions, {
      topic, question: finalResearchQuestion?.question ?? '', pt,
    })
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = pt ? 'mapa-conhecimento.md' : 'knowledge-map.md'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <button type="button" onClick={onBack} className="text-sm text-[var(--primary)] hover:underline">
        ← {pt ? 'Voltar' : 'Back'}
      </button>
      <StepHeader
        stepId="step7_reflection"
        title={pt ? 'Mapa do Conhecimento' : 'Knowledge Map'}
        subtitle={pt
          ? 'O que o projeto reuniu, de onde veio e o que você validou. Escolha uma afirmação para ver as ligações.'
          : 'What the project gathered, where it came from and what you validated. Pick a claim to see its links.'}
      />

      {!claim ? (
        <p className="rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {pt
            ? 'Ainda não há evidências. Extraia-as na Etapa 4 do Estágio 1 para construir o mapa.'
            : 'There is no evidence yet. Extract it in Step 4 of Stage 1 to build the map.'}
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-3 text-xs text-[var(--on_surface)]">
            <li className={`rounded-[var(--radius-sm)] border-2 px-2 py-1 ${linked}`}>
              {pt ? 'Contorno contínuo: ligado à afirmação escolhida' : 'Solid outline: linked to the chosen claim'}
            </li>
            <li className={`rounded-[var(--radius-sm)] border-2 px-2 py-1 ${tentative}`}>
              {pt ? 'Tracejado: sem fonte ou sugerido pela IA' : 'Dashed: no source or suggested by AI'}
            </li>
          </ul>
          <p className="text-xs text-[var(--on_surface_variant)]">
            {pt ? 'As afirmações foram extraídas com IA: confirme cada uma na fonte.' : 'Claims were extracted with AI: check each one against its source.'}
          </p>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <section aria-label={pt ? 'Fontes' : 'Sources'} className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--on_surface_variant)]">1 · {pt ? 'Fontes' : 'Sources'}</h3>
              {map.sources.map((s) => (
                <div key={s.id} data-linked={s.id === claim.sourceId} className={`${box} break-words ${s.id === claim.sourceId ? linked : plain}`}>
                  <p>{s.label}</p>
                  {s.meta && <p className="mt-1 text-xs text-[var(--on_surface_variant)]">{s.meta}</p>}
                </div>
              ))}
            </section>

            <section aria-label={pt ? 'Afirmações' : 'Claims'} className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--on_surface_variant)]">2 · {pt ? 'Afirmações' : 'Claims'}</h3>
              {map.claims.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === claim.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`${box} block w-full text-left ${!c.sourceId ? tentative : c.id === claim.id ? 'border-[var(--primary)]' : plain}`}
                >
                  {c.text}
                  {!c.sourceId && <span className="mt-1 block text-xs text-amber-800">{pt ? 'Sem fonte identificada' : 'No source identified'}</span>}
                </button>
              ))}
            </section>

            <section aria-label={pt ? 'Conceitos' : 'Concepts'} className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--on_surface_variant)]">3 · {pt ? 'Conceitos' : 'Concepts'}</h3>
              {map.concepts.length === 0 && (
                <p className="text-xs text-[var(--on_surface_variant)]">
                  {pt ? 'Gere a estrutura de conhecimento nas Etapas 6-7.' : 'Generate the knowledge structure in Steps 6-7.'}
                </p>
              )}
              {map.concepts.map((concept) => {
                const decision = conceptDecisions[concept.id]
                const pending = !concept.inEvidence && !decision
                const isLinked = claim.conceptIds.includes(concept.id)
                return (
                  <div key={concept.id} className={`${box} ${pending ? tentative : isLinked ? linked : plain}`}>
                    <p className={`font-semibold ${decision === 'rejected' ? 'line-through' : ''}`}>{concept.label}</p>
                    <p className="mt-1 text-xs text-[var(--on_surface_variant)]">
                      {concept.inEvidence
                        ? (pt ? 'Aparece nas evidências' : 'Appears in the evidence')
                        : decision === 'accepted'
                          ? (pt ? 'Aceite por si' : 'Accepted by you')
                          : decision === 'rejected'
                            ? (pt ? 'Rejeitado' : 'Rejected')
                            : (pt ? 'Sugestão da IA, por decidir' : 'AI suggestion, to decide')}
                    </p>
                    {!concept.inEvidence && (
                      <div className="mt-2 flex gap-2">
                        {(['accepted', 'rejected'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={decision === value}
                            aria-label={`${value === 'accepted' ? (pt ? 'Aceitar' : 'Accept') : (pt ? 'Rejeitar' : 'Reject')} ${concept.label}`}
                            onClick={() => setConceptDecision(concept.id, value)}
                            className={`min-h-[44px] flex-1 rounded-[var(--radius-sm)] border text-xs font-medium ${decision === value ? 'border-[var(--primary)] bg-[var(--secondary_container)]' : 'border-[var(--outline_variant)]'}`}
                          >
                            {value === 'accepted' ? (pt ? 'Aceitar' : 'Accept') : (pt ? 'Rejeitar' : 'Reject')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </section>

            <div className="space-y-4">
              <section aria-label={pt ? 'Questões em aberto' : 'Open questions'} className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--on_surface_variant)]">4 · {pt ? 'Questões em aberto' : 'Open questions'}</h3>
                {map.questions.length === 0 && <p className="text-xs text-[var(--on_surface_variant)]">{pt ? 'Ainda não há questões registadas.' : 'No questions recorded yet.'}</p>}
                {map.questions.map((q) => (
                  <div key={q.id} className={`${box} ${q.conceptIds.some((id) => claim.conceptIds.includes(id)) ? linked : plain}`}>{q.text}</div>
                ))}
              </section>
              <section aria-label={pt ? 'Produtos' : 'Outputs'} className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--on_surface_variant)]">5 · {pt ? 'Produtos' : 'Outputs'}</h3>
                <div className={`${box} ${claim.products.length ? linked : plain}`}>
                  {claim.products.length
                    ? `${pt ? 'Usam a afirmação escolhida' : 'Use the chosen claim'}: ${claim.products.join(', ')}`
                    : (pt ? 'Nenhum produto usa a afirmação escolhida.' : 'No output uses the chosen claim.')}
                </div>
              </section>
            </div>
          </div>

          <section aria-labelledby="knowledge-card" className="space-y-3 rounded-[var(--radius-md)] border border-[var(--outline_variant)] bg-[var(--surface_container_lowest)] p-4">
            <h3 id="knowledge-card" className="text-base font-semibold text-[var(--on_surface)]">{pt ? 'Ficha de conhecimento' : 'Knowledge card'}</h3>
            <p className="text-xs text-[var(--on_surface_variant)]">
              {pt ? 'Uma ficha por projeto, escrita por si. ' : 'One card per project, written by you. '}
              {source ? `${pt ? 'Fonte da afirmação escolhida' : 'Source of the chosen claim'}: ${source.label}` : ''}
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {CARD_FIELDS.map((field) => (
                <label key={field.key} className="block text-xs font-semibold text-[var(--on_surface)]">
                  {pt ? field.pt : field.en}
                  <textarea
                    rows={3}
                    value={knowledgeCard[field.key]}
                    placeholder={pt ? field.hintPt : field.hintEn}
                    onChange={(event) => setKnowledgeCard({ [field.key]: event.target.value })}
                    className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] p-2 text-sm font-normal"
                  />
                </label>
              ))}
            </div>
            <button type="button" onClick={download} className="min-h-[44px] rounded-[var(--radius-md)] bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on_primary)]">
              {pt ? 'Exportar para Obsidian (.md)' : 'Export to Obsidian (.md)'}
            </button>
            <p className="text-xs text-[var(--on_surface_variant)]">
              {pt ? 'Fica neste dispositivo. Não escreva dados de alunos.' : 'Stays on this device. Do not write student data.'}
            </p>
          </section>
        </>
      )}
    </div>
  )
}
