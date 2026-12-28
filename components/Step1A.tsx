'use client'

import { useState } from 'react'
import { useWizardStore } from '@/store/wizardStore'
import type { ComparisonResult } from '@/types/research-workflow'
import { useI18n } from '@/components/I18nProvider'
import StepHeader from '@/components/StepHeader'
import { parseAiJson } from '@/lib/parseAiJson'
import { safeFetch } from '@/lib/safeFetch'

/** What each mode really returns: keep in step with the `rq_analysis` prompts. */
const MODES = [
  {
    value: 'quick',
    whenPt: 'Para uma primeira triagem, quando ainda está a explorar.',
    whenEn: 'For a first pass, while you are still exploring.',
    getsPt: 'um ponto forte, um ponto fraco, uma pontuação e a recomendação final.',
    getsEn: 'one strength, one weakness, a score and the final recommendation.',
  },
  {
    value: 'advanced',
    whenPt: 'Para decidir com fundamento antes de fixar a pergunta. Demora mais.',
    whenEn: 'To decide on solid grounds before fixing the question. Takes longer.',
    getsPt: 'tipo de pergunta, pontos fortes e fracos, riscos, viabilidade em 3 a 6 semanas, pontuação e a recomendação final.',
    getsEn: 'question type, strengths and weaknesses, risks, feasibility in 3 to 6 weeks, a score and the final recommendation.',
  },
] as const

export default function Step1A() {
  const { locale, t } = useI18n()
  const { selectedRQs, setComparisonResult, setWorkflowStep, setAnalysis } = useWizardStore()
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<'quick' | 'advanced'>('quick')
  const [error, setError] = useState('')
  const isPortuguese = locale === 'pt-PT'

  const runAnalysis = async () => {
    if (selectedRQs.length < 2) {
      setError(t('steps.step1A.invalidSelection'))
      return
    }

    setLoading(true)
    setError('')

    try {
      const { response: res, json } = await safeFetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: 1,
          promptId: 'rq_analysis',
          stepId: 'step1',
          stepLabel: t('workflow.step1a_compare.label'),
          selectedQuestions: selectedRQs,
          selectedRQs,
          mode,
          locale,
        }),
      })

      const payload = json?.data ?? json

      if (!res.ok || !json?.ok) {
        throw new Error((json?.details || json?.error || t('api.genericFailure')) as string)
      }

      setAnalysis(payload.output)
      try {
        const parsed = parseAiJson<{
          comparisons?: ComparisonResult['comparisons']
          recommended_question?: string
          recommendation_reason?: string
        }>(payload.output)
        const comparisonResult: ComparisonResult = {
          mode,
          // The model writes snake_case; keep only well-formed entries.
          comparisons: (Array.isArray(parsed?.comparisons) ? parsed.comparisons : [])
            .filter((entry) => typeof entry?.question === 'string')
            .map((entry) => ({
              ...entry,
              epistemicType: entry.epistemicType ?? (entry as { epistemic_type?: string }).epistemic_type,
              strengths: Array.isArray(entry.strengths) ? entry.strengths : [],
              weaknesses: Array.isArray(entry.weaknesses) ? entry.weaknesses : [],
              risks: Array.isArray(entry.risks) ? entry.risks : undefined,
            })),
          recommendedQuestion: parsed?.recommended_question || '',
          recommendationReason: parsed?.recommendation_reason || '',
        }
        setComparisonResult(comparisonResult)
      } catch {
        // The model answered in prose instead of JSON: keep its text as the comparison so the
        // learner is not left at a dead end (Step 1B needs a comparison to synthesise from).
        const prose = typeof payload.output === 'string' ? payload.output.trim() : ''
        if (!prose) throw new Error(t('api.genericFailure'))
        setComparisonResult({
          mode,
          comparisons: [],
          recommendedQuestion: '',
          recommendationReason: prose.slice(0, 1500),
        })
      }
      setWorkflowStep('step1b_synthesize')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('api.genericFailure'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <StepHeader stepId="step1a_compare" title={t('steps.step1A.title')} />

      <div className="space-y-3">
        <div className="font-label text-xs font-semibold uppercase tracking-[0.1em] text-[var(--on_surface)] opacity-60">{t('steps.step1A.selectedTitle')}</div>
        {selectedRQs.map((rq, i) => (
          <div key={i} className="tonal-card ghost-border p-3 text-sm">
            {rq}
          </div>
        ))}
      </div>

      {error && (
        <div className="ai-needs-validation rounded-[var(--radius-md)] p-3 text-sm">
          {error}
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-[var(--on_surface)]">
          {isPortuguese ? 'Que análise quer?' : 'Which analysis do you want?'}
        </legend>
        <div className="grid gap-3 md:grid-cols-2">
          {MODES.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer gap-3 rounded-[var(--radius-md)] border-2 p-4 text-sm ${mode === option.value ? 'border-[var(--primary)] bg-[var(--surface_container_low)]' : 'border-[var(--outline_variant)]'}`}
            >
              <input type="radio" name="analysis-mode" value={option.value} checked={mode === option.value} onChange={() => setMode(option.value)} />
              <span className="space-y-2">
                <span className="block font-semibold text-[var(--on_surface)]">{t(`steps.step1A.${option.value}`)}</span>
                <span className="block text-[var(--on_surface)]">{isPortuguese ? option.whenPt : option.whenEn}</span>
                <span className="block text-xs text-[var(--on_surface_variant)]">{isPortuguese ? 'Recebe, por pergunta:' : 'You get, per question:'}</span>
                <span className="block text-xs text-[var(--on_surface_variant)]">{isPortuguese ? option.getsPt : option.getsEn}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <button
        onClick={runAnalysis}
        disabled={loading}
        className="primary-gradient rounded-[var(--radius-md)] px-5 py-2.5 font-semibold text-[var(--on_primary)] transition hover:brightness-110 disabled:opacity-50"
      >
        {loading ? t('steps.step1A.running') : t('steps.step1A.run')}
      </button>
    </div>
  )
}
