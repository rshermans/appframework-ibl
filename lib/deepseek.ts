import OpenAI from 'openai'
import { withTimeout } from '@/lib/timeoutHelper'

/**
 * Second provider, used only when every OpenAI attempt failed. DeepSeek speaks the Chat Completions
 * format (not the Responses API). Off unless DEEPSEEK_API_KEY is set.
 */
export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com'
export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-flash'

export const isDeepSeekConfigured = (): boolean => Boolean(process.env.DEEPSEEK_API_KEY)

export async function callDeepSeek(args: {
  system: string
  user: string
  maxTokens: number
  timeoutMs: number
  json: boolean
}): Promise<{ content: string; tokens: number; model: string }> {
  const model = process.env.DEEPSEEK_MODEL || DEEPSEEK_DEFAULT_MODEL
  const client = new OpenAI({
    apiKey: process.env.DEEPSEEK_API_KEY,
    baseURL: DEEPSEEK_BASE_URL,
    maxRetries: 0,
    timeout: args.timeoutMs,
  })

  const response = await withTimeout(
    client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: args.system },
        { role: 'user', content: args.user },
      ],
      max_tokens: args.maxTokens,
      ...(args.json ? { response_format: { type: 'json_object' as const } } : {}),
      // Thinking is on by default and too slow for the server time limit.
      ...({ thinking: { type: 'disabled' } } as object),
    }),
    { timeoutMs: args.timeoutMs }
  )

  const content = response.choices?.[0]?.message?.content?.trim() ?? ''
  if (!content) throw new Error('empty output')
  return { content, tokens: response.usage?.total_tokens || 0, model }
}

/** Provider error texts can echo part of a key: keep only the status for auth failures. */
export function describeDeepSeekFailure(error: unknown): string {
  if ((error as { status?: number } | null)?.status === 401) return 'DeepSeek: key rejected (401)'
  const message = error instanceof Error ? error.message : String(error)
  return `DeepSeek: ${message.slice(0, 160)}`
}
