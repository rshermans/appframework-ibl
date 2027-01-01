import { describe, expect, it } from 'vitest'
import { sanitizeProps, isEventName } from '@/lib/events'
import { diffEvents } from '@/lib/eventDiff'
import { buildInteractionsCsv } from '@/lib/adminExport'
import { useWizardStore } from '@/store/wizardStore'

const base = () => useWizardStore.getState()
const names = (patch: Record<string, unknown>, prev = base()) => diffEvents(prev, { ...prev, ...patch } as never).map((e) => e.name)

describe('learning events', () => {
  it('drops anything that could carry what the learner wrote', () => {
    expect(sanitizeProps('comparison_done', { mode: 'advanced', questions: 2, question: 'texto livre' })).toEqual({ mode: 'advanced', questions: 2 })
    expect(sanitizeProps('output_created', { kind: 'uma frase com espaços' })).toEqual({})
    expect(isEventName('toString')).toBe(false)
  })

  it('records whether the learner followed the AI recommendation', () => {
    const prev = { ...base(), selectedRQs: ['A?', 'B?'], comparisonResult: { mode: 'quick', comparisons: [], recommendedQuestion: 'A?', recommendationReason: '' } } as never
    const events = diffEvents(prev, { ...(prev as object), finalResearchQuestion: { question: 'B?', justification: '', derivedFromQuestions: [], approvedByUser: true } } as never)
    expect(events).toEqual([{ name: 'final_question_approved', props: { matchesRecommendation: false, isSelectedCandidate: true, mode: 'quick' } }])
  })

  it('records concept decisions and each newly filled card field once', () => {
    expect(names({ conceptDecisions: { x: 'rejected' } })).toEqual(['concept_decided'])
    expect(names({ knowledgeCard: { when: 'a', steps: '', limits: '', verify: '' } })).toEqual(['knowledge_card_updated'])
    const typing = { ...base(), knowledgeCard: { when: 'a', steps: '', limits: '', verify: '' } }
    expect(names({ knowledgeCard: { when: 'ab', steps: '', limits: '', verify: '' } }, typing)).toEqual([])
    expect(names({})).toEqual([])
  })

  it('puts the event in the CSV without device details', () => {
    const csv = buildInteractionsCsv([{ createdAt: new Date(0), projectId: 'p', userId: null, stage: 1, stepId: 's', stepLabel: 'concept_decided', mode: null, tokens: 0, userInput: '', aiOutput: '', metadata: { eventType: 'concept_decided', decision: 'accepted', device: 'Mozilla' } }])
    expect(csv).toContain('"concept_decided","{""decision"":""accepted""}"')
    expect(csv).not.toContain('Mozilla')
  })
})
