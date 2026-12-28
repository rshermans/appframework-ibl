import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import Stage3Reflection from '@/components/reflection/Stage3Reflection'
import { buildKnowledgeMap, knowledgeMapToMarkdown } from '@/lib/knowledgeMap'
import { useWizardStore } from '@/store/wizardStore'
import { evidenceRecord, readBlobText, renderStep, resetStore } from '../helpers'

const records = [
  evidenceRecord({ id: 'e1', claim: 'O aquecimento causa branqueamento.', citation: 'Silva (2020).', findings: [] }),
  evidenceRecord({ id: 'e2', claim: 'A proteção ajuda.', citation: '', sourceArticleId: undefined, sourceArticleTitle: '', findings: [] }),
] as never[]
const structure = { topics: ['Branqueamento'], subtopics: [], conceptMapNodes: ['Aquecimento', 'Adaptação'], conceptMapEdges: [] }
const poster = { title: 'P', layoutSuggestion: '', fidelityScore: 1, sections: [{ label: 'a', content: 'b', anchors: [{ claimText: 'c', evidenceRecordId: 'e1', citationKey: 'k', validated: true }] }] }
const state = () => useWizardStore.getState()

const build = () =>
  buildKnowledgeMap({
    evidenceRecords: records, knowledgeStructure: structure, extensionPlan: null, pt: true,
    explanationDraft: { outline: [], argumentCore: '', evidenceReferences: [], bibliography: [], openIssues: ['E a adaptação?'] },
    outputs: { poster },
  })

describe('knowledge map data', () => {
  it('links claims to sources, concepts and outputs, and flags what is not supported', () => {
    const map = build()
    expect(map.claims[0]).toMatchObject({ conceptIds: ['aquecimento', 'branqueamento'], products: ['Póster'] })
    expect(map.claims[0].sourceId).not.toBeNull()
    expect(map.claims[1].sourceId).toBeNull()
    expect(map.concepts.find((c) => c.label === 'Adaptação')?.inEvidence).toBe(false)
    expect(map.questions[0].conceptIds).toEqual(['adaptacao'])
  })

  it('exports Obsidian links, keeps the card and drops rejected concepts', () => {
    const md = knowledgeMapToMarkdown(build(), { when: 'Na aula', steps: '', limits: '', verify: '' }, { adaptacao: 'rejected' }, { topic: 'Corais', question: 'Q?', pt: true })
    expect(md).toContain('# Corais')
    expect(md).toContain('Na aula')
    expect(md).toContain('[[Aquecimento]]')
    expect(md).not.toContain('[[Adaptação]]')
    expect(md).toContain('Fonte: não identificada')
  })
})

describe('Stage 3 knowledge map screen', () => {
  beforeEach(() => resetStore({ stage: 3, topic: 'Corais', evidenceRecords: records, knowledgeStructure: structure }))
  afterEach(() => vi.restoreAllMocks())

  const open = () => {
    renderStep(<Stage3Reflection />)
    fireEvent.click(screen.getByRole('button', { name: /Mapa do Conhecimento/ }))
  }

  it('lets the teacher pick claims, decide AI concepts, write the card and export', async () => {
    open()
    const claims = screen.getByRole('region', { name: 'Afirmações' })
    fireEvent.click(within(claims).getByRole('button', { name: /A proteção ajuda/ }))
    expect(within(claims).getByRole('button', { name: /A proteção ajuda/ })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Aceitar Adaptação' }))
    expect(state().conceptDecisions).toEqual({ adaptacao: 'accepted' })
    fireEvent.change(screen.getByLabelText('Quando usar'), { target: { value: 'Na aula' } })
    expect(state().knowledgeCard.when).toBe('Na aula')

    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return 'blob:x' }) as never
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Exportar para Obsidian (.md)' }))
    expect(await readBlobText(blob!)).toContain('sugerido pela IA, aceite por mim')
  })

  it('says what to do when there is no evidence', () => {
    resetStore({ stage: 3, evidenceRecords: [] })
    open()
    expect(screen.getByText(/Ainda não há evidências/)).toBeInTheDocument()
  })
})
