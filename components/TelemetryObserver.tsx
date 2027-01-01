'use client'

import { useEffect } from 'react'
import { useWizardStore } from '@/store/wizardStore'
import { diffEvents } from '@/lib/eventDiff'
import type { LearningEvent } from '@/lib/events'
import type { WizardState } from '@/types/wizard'

/** Fire and forget: telemetry must never get in the learner's way. */
function send(state: WizardState, event: LearningEvent) {
  if (!state.aiConsentAccepted || !state.projectId) return
  void Promise.resolve(
    fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: state.projectId,
        sessionId: state.sessionId,
        stage: state.stage,
        stepId: state.workflowStep,
        name: event.name,
        props: event.props,
        aiConsentAccepted: true,
      }),
      keepalive: true,
    })
  ).catch(() => undefined)
}

export default function TelemetryObserver() {
  useEffect(() => {
    send(useWizardStore.getState(), { name: 'step_viewed', props: {} })
    return useWizardStore.subscribe((next, prev) => {
      // A reset starts a new project: nothing there is something the learner "did".
      if (next.projectId !== prev.projectId) return
      diffEvents(prev, next).forEach((event) => send(next, event))
    })
  }, [])

  return null
}
