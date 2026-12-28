import type {
  ConceptDecision, EvidenceRecord, ExplanationDraft, ExtensionPath, KnowledgeCard, KnowledgeStructure,
} from '@/types/research-workflow'

/**
 * Stage 3 knowledge map, derived only from what the project already holds (no AI call).
 * Claims were extracted by AI: "sourced" means a source is identified, not that the claim was checked.
 */
export interface MapSource { id: string; label: string; meta: string }
export interface MapClaim { id: string; text: string; sourceId: string | null; conceptIds: string[]; products: string[] }
export interface MapConcept { id: string; label: string; inEvidence: boolean }
export interface MapQuestion { id: string; text: string; conceptIds: string[] }
export interface KnowledgeMap { sources: MapSource[]; claims: MapClaim[]; concepts: MapConcept[]; questions: MapQuestion[] }

interface Anchored { anchors?: Array<{ evidenceRecordId: string }> }
export interface MapOutputs {
  poster?: { sections?: Anchored[] }
  podcast?: { segments?: Anchored[] }
  videocast?: { scenes?: Anchored[] }
  oral?: { slides?: Anchored[] }
}

export const PRODUCT_LABELS = {
  poster: { pt: 'Póster', en: 'Poster' },
  podcast: { pt: 'Podcast', en: 'Podcast' },
  videocast: { pt: 'Vídeo', en: 'Video' },
  oral: { pt: 'Apresentação oral', en: 'Oral presentation' },
} as const

const MAX_CONCEPTS = 30

const SOURCE_TYPES: Record<string, { pt: string; en: string }> = {
  paper: { pt: 'Artigo', en: 'Paper' },
  report: { pt: 'Relatório', en: 'Report' },
  website: { pt: 'Página web', en: 'Website' },
  book: { pt: 'Livro', en: 'Book' },
}

/** Lower case without accents, so "Branqueamento" matches "branqueamento". */
const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const mentions = (haystack: string, needle: string) => {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack)
}

export function buildKnowledgeMap(input: {
  evidenceRecords: EvidenceRecord[]
  knowledgeStructure: KnowledgeStructure | null
  explanationDraft: ExplanationDraft | null
  extensionPlan: ExtensionPath[] | null
  outputs: MapOutputs
  pt: boolean
}): KnowledgeMap {
  const { evidenceRecords, knowledgeStructure, explanationDraft, extensionPlan, outputs, pt } = input

  const recordText = new Map(
    evidenceRecords.map((r) => [r.id, fold([r.title, r.claim, ...(r.findings ?? []), r.citation].join(' '))])
  )

  const conceptLabels = new Map<string, string>()
  for (const label of [...(knowledgeStructure?.conceptMapNodes ?? []), ...(knowledgeStructure?.topics ?? [])]) {
    const key = fold(String(label ?? ''))
    if (key && !conceptLabels.has(key)) conceptLabels.set(key, String(label).trim())
  }
  const concepts: MapConcept[] = Array.from(conceptLabels.entries())
    .slice(0, MAX_CONCEPTS)
    .map(([key, label]) => ({ id: key, label, inEvidence: Array.from(recordText.values()).some((t) => mentions(t, key)) }))

  const productsByRecord = new Map<string, Set<string>>()
  const addProduct = (kind: keyof typeof PRODUCT_LABELS, items: Anchored[] | undefined) => {
    for (const item of items ?? []) {
      for (const anchor of item.anchors ?? []) {
        const set = productsByRecord.get(anchor.evidenceRecordId) ?? new Set<string>()
        set.add(PRODUCT_LABELS[kind][pt ? 'pt' : 'en'])
        productsByRecord.set(anchor.evidenceRecordId, set)
      }
    }
  }
  addProduct('poster', outputs.poster?.sections)
  addProduct('podcast', outputs.podcast?.segments)
  addProduct('videocast', outputs.videocast?.scenes)
  addProduct('oral', outputs.oral?.slides)

  const sources = new Map<string, MapSource>()
  const claims: MapClaim[] = evidenceRecords.map((record) => {
    const citation = record.citation?.trim() || record.sourceArticleTitle?.trim() || ''
    const sourceId = record.sourceArticleId || (citation ? fold(citation) : null)
    if (sourceId && !sources.has(sourceId)) {
      sources.set(sourceId, { id: sourceId, label: citation || record.title, meta: record.sourceProvider ?? SOURCE_TYPES[record.sourceType]?.[pt ? 'pt' : 'en'] ?? '' })
    }
    const text = recordText.get(record.id) ?? ''
    return {
      id: record.id,
      text: record.claim,
      sourceId,
      conceptIds: concepts.filter((c) => mentions(text, c.id)).map((c) => c.id),
      products: Array.from(productsByRecord.get(record.id) ?? []),
    }
  })

  const questionTexts = new Map<string, string>()
  for (const text of [...(explanationDraft?.openIssues ?? []), ...(extensionPlan ?? []).map((p) => p.gapAddressed)]) {
    const key = fold(String(text ?? ''))
    if (key && !questionTexts.has(key)) questionTexts.set(key, String(text).trim())
  }
  const questions = Array.from(questionTexts.entries()).map(([key, text]) => ({
    id: key,
    text,
    conceptIds: concepts.filter((c) => mentions(key, c.id)).map((c) => c.id),
  }))

  return { sources: Array.from(sources.values()), claims, concepts, questions }
}

/** One Markdown note; [[links]] become notes in Obsidian. Rejected concepts are left out. */
export function knowledgeMapToMarkdown(
  map: KnowledgeMap,
  card: KnowledgeCard,
  decisions: Record<string, ConceptDecision>,
  meta: { topic: string; question: string; pt: boolean }
): string {
  const { topic, question, pt } = meta
  const t = (a: string, b: string) => (pt ? a : b)
  const line = (value: string) => value.replace(/\s+/g, ' ').trim()
  const concepts = map.concepts.filter((c) => decisions[c.id] !== 'rejected')
  const link = (id: string) => {
    const concept = concepts.find((c) => c.id === id)
    return concept ? `[[${concept.label.replace(/[[\]|#^]/g, ' ').trim()}]]` : ''
  }

  const out = [`# ${topic || t('Mapa do conhecimento', 'Knowledge map')}`, '']
  if (question) out.push(`> ${line(question)}`, '')

  out.push(`## ${t('Ficha de conhecimento', 'Knowledge card')}`, '')
  const fields: Array<[string, string]> = [
    [t('Quando usar', 'When to use'), card.when],
    [t('Passos', 'Steps'), card.steps],
    [t('Limites', 'Limits'), card.limits],
    [t('Como verificar', 'How to verify'), card.verify],
  ]
  for (const [label, value] of fields) out.push(`### ${label}`, value.trim() || t('(por preencher)', '(to fill in)'), '')

  out.push(`## ${t('Afirmações', 'Claims')}`, t('_Extraídas com IA: confirme cada uma na fonte._', '_Extracted with AI: check each one against its source._'), '')
  for (const claim of map.claims) {
    const source = map.sources.find((s) => s.id === claim.sourceId)
    out.push(`- ${line(claim.text)}`)
    out.push(`  - ${t('Fonte', 'Source')}: ${source ? line(source.label) : t('não identificada', 'not identified')}`)
    const linked = claim.conceptIds.map(link).filter(Boolean)
    if (linked.length) out.push(`  - ${t('Conceitos', 'Concepts')}: ${linked.join(', ')}`)
    if (claim.products.length) out.push(`  - ${t('Usada em', 'Used in')}: ${claim.products.join(', ')}`)
  }

  out.push('', `## ${t('Conceitos', 'Concepts')}`)
  for (const concept of concepts) {
    const note = concept.inEvidence
      ? ''
      : decisions[concept.id] === 'accepted'
        ? t(' (sugerido pela IA, aceite por mim)', ' (suggested by AI, accepted by me)')
        : t(' (sugerido pela IA, por validar)', ' (suggested by AI, not yet validated)')
    out.push(`- ${link(concept.id)}${note}`)
  }

  if (map.questions.length) {
    out.push('', `## ${t('Questões em aberto', 'Open questions')}`, ...map.questions.map((q) => `- ${line(q.text)}`))
  }
  return out.join('\n') + '\n'
}
