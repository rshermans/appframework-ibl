import type { LearningEvent } from '@/lib/events'
import type { WizardState } from '@/types/wizard'

const average = (values: number[]) =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100 : undefined

const filled = (card: WizardState['knowledgeCard']) => Object.values(card).filter((v) => v.trim()).length

/** Derives events from what changed in the project, so no screen has to remember to log. */
export function diffEvents(prev: WizardState, next: WizardState): LearningEvent[] {
  const events: LearningEvent[] = []
  const add = (name: LearningEvent['name'], props: LearningEvent['props'] = {}) => events.push({ name, props })

  if (prev.workflowStep !== next.workflowStep || prev.stage !== next.stage) add('step_viewed')

  if (next.comparisonResult && next.comparisonResult !== prev.comparisonResult) {
    add('comparison_done', { mode: next.comparisonResult.mode, questions: next.selectedRQs.length })
  }

  const rq = next.finalResearchQuestion
  if (rq?.approvedByUser && !prev.finalResearchQuestion?.approvedByUser) {
    add('final_question_approved', {
      matchesRecommendation: rq.question === next.comparisonResult?.recommendedQuestion,
      isSelectedCandidate: next.selectedRQs.includes(rq.question),
      mode: next.comparisonResult?.mode ?? 'none',
    })
  }

  if (next.searchDesign && !prev.searchDesign) add('search_design_created')
  if (next.evidenceRecords.length > prev.evidenceRecords.length) add('evidence_added', { count: next.evidenceRecords.length })
  if (next.glossarySeen && !prev.glossarySeen) add('glossary_seen')
  if (next.explanationDraft && next.explanationDraft !== prev.explanationDraft) add('explanation_created')

  for (const kind of ['poster', 'podcast', 'videocast', 'game', 'oral'] as const) {
    if (next.multimodalOutputs[kind] && next.multimodalOutputs[kind] !== prev.multimodalOutputs[kind]) add('output_created', { kind })
  }

  for (const [id, decision] of Object.entries(next.conceptDecisions)) {
    if (prev.conceptDecisions[id] !== decision) add('concept_decided', { decision })
  }

  const assessment = next.selfAssessment
  if (assessment && assessment !== prev.selfAssessment) {
    const learnerAverage = average(assessment.rubricDimensions.map((d) => d.score))
    const aiAverage = average(assessment.rubricDimensions.flatMap((d) => (typeof d.aiSuggestedScore === 'number' ? [d.aiSuggestedScore] : [])))
    add('self_assessment_saved', {
      rated: assessment.rubricDimensions.length,
      ...(learnerAverage !== undefined ? { learnerAverage } : {}),
      ...(aiAverage !== undefined ? { aiAverage } : {}),
    })
  }

  if (next.reflectionJournal.length > prev.reflectionJournal.length) add('reflection_added', { count: next.reflectionJournal.length })
  if (next.extensionPlan && next.extensionPlan !== prev.extensionPlan) add('extension_created', { paths: next.extensionPlan.length })

  // Counted per field, not per keystroke
  if (filled(next.knowledgeCard) > filled(prev.knowledgeCard)) add('knowledge_card_updated', { fieldsFilled: filled(next.knowledgeCard) })

  return events
}
