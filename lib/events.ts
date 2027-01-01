/**
 * Learning-path events: what the learner did, as categories and numbers only.
 * Never free text, so nothing they wrote travels with an event.
 */
export const EVENT_PROPS = {
  step_viewed: [],
  comparison_done: ['mode', 'questions'],
  final_question_approved: ['matchesRecommendation', 'isSelectedCandidate', 'mode'],
  search_design_created: [],
  evidence_added: ['count'],
  glossary_seen: [],
  explanation_created: [],
  output_created: ['kind'],
  concept_decided: ['decision'],
  self_assessment_saved: ['rated', 'learnerAverage', 'aiAverage'],
  reflection_added: ['count'],
  extension_created: ['paths'],
  knowledge_card_updated: ['fieldsFilled'],
} as const

export type EventName = keyof typeof EVENT_PROPS
export type EventProps = Record<string, string | number | boolean>

export interface LearningEvent {
  name: EventName
  props: EventProps
}

export const isEventName = (value: unknown): value is EventName =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(EVENT_PROPS, value)

/** Keeps only the listed keys, and only numbers, booleans or short machine-like words. */
export function sanitizeProps(name: EventName, props: unknown): EventProps {
  const source = props && typeof props === 'object' ? (props as Record<string, unknown>) : {}
  const clean: EventProps = {}
  for (const key of EVENT_PROPS[name] as readonly string[]) {
    const value = source[key]
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) clean[key] = value
    else if (typeof value === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(value)) clean[key] = value
  }
  return clean
}
