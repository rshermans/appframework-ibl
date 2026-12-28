/** CSV for the admin download: people and projects appear as codes, never as ids, names or emails. */
export interface ExportRow {
  createdAt: Date
  projectId: string
  userId: string | null
  stage: number
  stepId: string
  stepLabel: string
  mode: string | null
  tokens: number
  userInput: string
  aiOutput: string
}

const HEADER = ['data', 'utilizador', 'projeto', 'estagio', 'etapa', 'nome_etapa', 'modo', 'tokens', 'texto_enviado', 'resposta_ia']

/** Quotes every cell and defuses formulas, which spreadsheets would otherwise run on open. */
export function csvCell(value: string | number): string {
  const text = String(value)
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

export function buildInteractionsCsv(rows: ExportRow[]): string {
  const codes = (prefix: string) => {
    const seen = new Map<string, string>()
    return (id: string) => {
      if (!seen.has(id)) seen.set(id, `${prefix}${String(seen.size + 1).padStart(3, '0')}`)
      return seen.get(id) as string
    }
  }
  const user = codes('U')
  const project = codes('P')
  const lines = rows.map((row) =>
    [
      row.createdAt.toISOString(),
      row.userId ? user(row.userId) : 'sem_login',
      project(row.projectId),
      row.stage,
      row.stepId,
      row.stepLabel,
      row.mode ?? '',
      row.tokens,
      row.userInput,
      row.aiOutput,
    ].map(csvCell).join(',')
  )
  return [HEADER.join(','), ...lines].join('\r\n') + '\r\n'
}
