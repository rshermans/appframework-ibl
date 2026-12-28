import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import Step1A from '@/components/Step1A'
import Step1B from '@/components/Step1B'
import { useWizardStore } from '@/store/wizardStore'
import { aiOk, mockFetch, renderStep, resetStore } from '../helpers'

afterEach(() => vi.restoreAllMocks())

describe('Step 1A analysis modes', () => {
  it('says what each mode returns, and Step 1B shows the advanced analysis', async () => {
    resetStore({ selectedRQs: ['Pergunta A?', 'Pergunta B?'] })
    const net = mockFetch({
      ai: () => aiOk({
        comparisons: [{ question: 'Pergunta A?', epistemic_type: 'causal', strengths: ['Clara'], weaknesses: ['Ampla'], risks: ['Poucas fontes'], feasibility: 'Possível', score: 4 }],
        recommended_question: 'Pergunta A?', recommendation_reason: 'Motivo',
      }),
    })
    const view = renderStep(<Step1A />)
    expect(screen.getByText(/um ponto forte, um ponto fraco/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Avançada/ }))
    fireEvent.click(screen.getByRole('button', { name: /Executar análise/ }))
    await waitFor(() => expect(useWizardStore.getState().comparisonResult?.mode).toBe('advanced'))
    expect(net.ai()[0].body.mode).toBe('advanced')
    view.unmount()

    renderStep(<Step1B />)
    expect(screen.getByText('Comparação pergunta a pergunta')).toBeInTheDocument()
    for (const text of [/causal/, 'Ampla', 'Poucas fontes', /Possível/]) expect(screen.getByText(text)).toBeInTheDocument()
  })
})
