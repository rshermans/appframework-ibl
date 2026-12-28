import OpenAI from 'openai'
import { withTimeout, TimeoutError, isAbortedError } from '@/lib/timeoutHelper'
import { API_CONFIG, getTimeRemaining, canContinueProcessing } from '@/lib/apiTimeout'
import { callDeepSeek, describeDeepSeekFailure, isDeepSeekConfigured } from '@/lib/deepseek'
import { chooseModel, getNextFallbackModel, isReasoningModel, modelLogTag, type ModelSelection } from '@/lib/modelSelector'

const apiKey = process.env.OPENAI_API_KEY
if (!apiKey) {
  console.error('❌ OPENAI_API_KEY not found in environment')
}

const openai = new OpenAI({
  apiKey,
  timeout: API_CONFIG.OPENAI_TIMEOUT_MS,
  maxRetries: 1, // Let our code handle retries
})

function extractResponseText(response: any): string {
  if (typeof response?.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim()
  }

  const output = Array.isArray(response?.output) ? response.output : []
  const chunks: string[] = []

  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : []
    for (const part of content) {
      if (typeof part?.text === 'string' && part.text.trim()) {
        chunks.push(part.text.trim())
      }
    }
  }

  return chunks.join('\n').trim()
}

function buildJsonInstructions(systemPrompt: string): string {
  return systemPrompt.toLowerCase().includes('json')
    ? systemPrompt
    : systemPrompt + '\n\nRespond with valid JSON only.'
}

function buildJsonInput(userMessage: string): string {
  return userMessage.toLowerCase().includes('json')
    ? userMessage
    : userMessage + '\n\nReturn JSON.'
}

export interface ChatOptions {
  /** Overrides the per-complexity output cap (smaller = faster). */
  maxOutputTokens?: number
  /** Overrides the per-attempt timeout. */
  attemptTimeoutMs?: number
}

/** Time kept free for the DeepSeek fallback when it is configured. */
const DEEPSEEK_RESERVE_MS = 8000

/** Models the API said do not exist for this key: skipped for the life of the server instance. */
const unavailableModels = new Set<string>()

/** Hidden reasoning shares max_output_tokens, so reasoning models get headroom to still write the JSON. */
const REASONING_HEADROOM_TOKENS = 1500

const isModelMissing = (error: unknown): boolean => {
  const e = error as { status?: number; code?: string; message?: string } | null
  return e?.status === 404 || e?.code === 'model_not_found' || /model.*(does not exist|not found)/i.test(e?.message ?? '')
}

/** A rejected key fails every model alike, and the provider's text echoes part of the key: never pass it on. */
export const INVALID_KEY_MESSAGE =
  'A chave da OpenAI foi rejeitada (401). Quem gere a aplicação deve atualizar OPENAI_API_KEY no servidor e voltar a publicar. / ' +
  'The OpenAI API key was rejected (401). The administrator must update OPENAI_API_KEY on the server and redeploy.'

const isAuthError = (error: unknown): boolean => (error as { status?: number } | null)?.status === 401

/** Total time one call may spend across all fallback models (the route allows ~25s). */
const CALL_BUDGET_MS = API_CONFIG.FUNCTION_TIMEOUT_MS - 3000

export async function callChatGPT(
  systemPrompt: string,
  userMessage: string,
  stepId: string = 'generic_guidance',
  options: ChatOptions = {}
): Promise<{ content: string; tokens: number; model: string }> {
  const startTime = Date.now()
  const failedModels = new Set<string>(unavailableModels)
  const failureReasons: string[] = []

  const instructions = buildJsonInstructions(systemPrompt)
  const input = buildJsonInput(userMessage)

  // Pick the primary model based on step complexity
  const openaiBudget = CALL_BUDGET_MS - (isDeepSeekConfigured() ? DEEPSEEK_RESERVE_MS : 0)
  let keyRejected = false

  let selection = chooseModel(stepId)
  if (failedModels.has(selection.model)) selection = getNextFallbackModel(stepId, failedModels) ?? selection
  console.log(`🤖 [ChatGPT] Step: ${stepId} → Model: ${modelLogTag(selection)}`)

  while (true) {
    const { model } = selection
    const reasoning = isReasoningModel(model)

    try {
      // Attempt with current model + JSON format
      console.log(`[ChatGPT] Attempting ${modelLogTag(selection)} with JSON format...`)
      // Each attempt gets at most what is left of the budget, so a slow first model
      // cannot starve the fallback (that produced "Request timeout after 25000ms").
      const remaining = openaiBudget - (Date.now() - startTime)
      const attemptTimeout = Math.max(
        3000,
        Math.min(options.attemptTimeoutMs ?? (selection.complexity === 'fast' ? 10000 : 15000), remaining - 2000)
      )
      const response = await withTimeout(
        openai.responses.create({
          model,
          instructions,
          input,
          max_output_tokens:
            (options.maxOutputTokens ??
              (selection.complexity === 'heavy' ? 3000 : selection.complexity === 'fast' ? 1500 : 2000)) +
            (reasoning ? REASONING_HEADROOM_TOKENS : 0),
          text: { format: { type: 'json_object' } },
          ...(reasoning ? { reasoning: { effort: 'low' as const } } : {}),
        }),
        { timeoutMs: attemptTimeout }
      )

      let content = extractResponseText(response)
      const tokens = response.usage?.total_tokens || 0

      // If empty with JSON format, retry same model without format constraint
      if (!content && canContinueProcessing(startTime, 5000)) {
        console.log(`[ChatGPT] Empty response from ${model}, retrying without JSON format...`)
        const retryResponse = await withTimeout(
          openai.responses.create({
            model,
            instructions,
            input,
            max_output_tokens: 3000 + (reasoning ? REASONING_HEADROOM_TOKENS : 0),
            ...(reasoning ? { reasoning: { effort: 'low' as const } } : {}),
          }),
          { timeoutMs: Math.max(3000, Math.min(12000, openaiBudget - (Date.now() - startTime))) }
        )
        content = extractResponseText(retryResponse)
      }

      if (content) {
        console.log(`[ChatGPT] ✅ Success with ${modelLogTag(selection)} — ${content.length} chars, ${tokens} tokens, ${Date.now() - startTime}ms`)
        return { content, tokens, model }
      }

      // Content still empty → treat as failure for this model
      console.warn(`[ChatGPT] ${model} returned empty content (status: ${response.status ?? '?'}, incomplete: ${JSON.stringify(response.incomplete_details ?? null)})`)
      failureReasons.push(`${model}: empty output${response.incomplete_details?.reason ? ` (${response.incomplete_details.reason})` : ''}`)
      failedModels.add(model)
    } catch (error) {
      if (isAuthError(error)) {
        console.error('[ChatGPT] ❌ OPENAI_API_KEY rejected (401): no model can succeed')
        keyRejected = true
        break
      }
      const errMsg = error instanceof Error ? error.message : String(error)
      console.warn(`[ChatGPT] ${model} failed: ${errMsg}`)
      failureReasons.push(`${model}: ${errMsg.slice(0, 160)}`)
      if (isModelMissing(error)) unavailableModels.add(model)
      failedModels.add(model)
    }

    // ── Try next model in fallback chain ──
    if (!canContinueProcessing(startTime, 4000) || openaiBudget - (Date.now() - startTime) < 3000) {
      console.error(`[ChatGPT] Timeout budget exhausted after ${Date.now() - startTime}ms. Tried: ${[...failedModels].join(', ')}`)
      break
    }

    const next = getNextFallbackModel(stepId, failedModels)
    if (!next) {
      console.error(`[ChatGPT] All models exhausted: ${[...failedModels].join(', ')}`)
      break
    }

    selection = next
    console.log(`[ChatGPT] 🔄 Switching to fallback: ${modelLogTag(selection)}`)
  }

  // All OpenAI models failed: try the second provider, if there is one
  if (isDeepSeekConfigured()) {
    try {
      const result = await callDeepSeek({
        system: instructions,
        user: input,
        maxTokens:
          options.maxOutputTokens ??
          (selection.complexity === 'heavy' ? 3000 : selection.complexity === 'fast' ? 1500 : 2000),
        timeoutMs: Math.max(3000, Math.min(15000, CALL_BUDGET_MS - (Date.now() - startTime) - 500)),
        json: true,
      })
      console.log(`[ChatGPT] ✅ Fallback provider ${result.model} — ${Date.now() - startTime}ms`)
      return result
    } catch (error) {
      failureReasons.push(describeDeepSeekFailure(error))
      console.error(`[ChatGPT] ${failureReasons[failureReasons.length - 1]}`)
    }
  }

  if (keyRejected) {
    const deepseek = failureReasons.find((reason) => reason.startsWith('DeepSeek'))
    throw new Error(deepseek ? `${INVALID_KEY_MESSAGE} ${deepseek}` : INVALID_KEY_MESSAGE)
  }

  const totalTime = Date.now() - startTime
  const failedList = Array.from(failedModels).join(', ')
  console.error(`[ChatGPT] ❌ ALL MODELS EXHAUSTED after ${totalTime}ms. Tried: [${failedList}]`)
  
  throw new Error(
    `ChatGPT call failed: all models reached timeout or error (${failedList}). ` +
    `Step: ${stepId}, total_elapsed: ${totalTime}ms. Reasons: ${failureReasons.join(' | ') || 'n/a'}`
  )
}

/**
 * Prose variant: does NOT force JSON format or inject JSON instructions.
 * Use for conversational assistant responses where natural text is expected.
 */
export async function callChatGPTText(
  systemPrompt: string,
  userMessage: string,
  stepId: string = 'assistant_help',
  maxOutputTokens: number = 250
): Promise<{ content: string; tokens: number; model: string }> {
  const startTime = Date.now()
  const failedModels = new Set<string>()
  let keyRejected = false

  let selection = chooseModel(stepId)
  console.log(`🤖 [ChatGPTText] Step: ${stepId} → Model: ${modelLogTag(selection)}`)

  while (true) {
    const { model } = selection
    try {
      const response = await withTimeout(
        openai.responses.create({
          model,
          instructions: systemPrompt,
          input: userMessage,
          max_output_tokens: maxOutputTokens,
          // No json_object format — plain text response
        }),
        { timeoutMs: 12000 }
      )

      const content = extractResponseText(response)
      const tokens = response.usage?.total_tokens || 0

      if (content) {
        console.log(`[ChatGPTText] ✅ ${modelLogTag(selection)} — ${content.length} chars, ${tokens} tokens, ${Date.now() - startTime}ms`)
        return { content, tokens, model }
      }

      console.warn(`[ChatGPTText] ${model} returned empty content`)
      failedModels.add(model)
    } catch (error) {
      if (isAuthError(error)) {
        console.error('[ChatGPTText] ❌ OPENAI_API_KEY rejected (401)')
        keyRejected = true
        break
      }
      const errMsg = error instanceof Error ? error.message : String(error)
      console.warn(`[ChatGPTText] ${model} failed: ${errMsg}`)
      failedModels.add(model)
    }

    if (!canContinueProcessing(startTime, 4000)) break

    const next = getNextFallbackModel(stepId, failedModels)
    if (!next) break

    selection = next
    console.log(`[ChatGPTText] 🔄 Switching to fallback: ${modelLogTag(selection)}`)
  }

  if (isDeepSeekConfigured()) {
    try {
      return await callDeepSeek({
        system: systemPrompt,
        user: userMessage,
        maxTokens: maxOutputTokens,
        timeoutMs: Math.max(3000, Math.min(12000, CALL_BUDGET_MS - (Date.now() - startTime) - 500)),
        json: false,
      })
    } catch (error) {
      console.error(`[ChatGPTText] ${describeDeepSeekFailure(error)}`)
    }
  }

  if (keyRejected) throw new Error(INVALID_KEY_MESSAGE)
  throw new Error(`ChatGPTText failed: all models exhausted. Step: ${stepId}`)
}


export async function streamChatGPT(
  systemPrompt: string,
  userMessage: string,
  onChunk: (chunk: string) => void,
  stepId: string = 'generic_guidance'
): Promise<number> {
  const startTime = Date.now()
  const failedModels = new Set<string>()

  const instructions = buildJsonInstructions(systemPrompt)
  const input = buildJsonInput(userMessage)

  let selection = chooseModel(stepId)
  console.log(`🤖 [StreamChatGPT] Step: ${stepId} → Model: ${modelLogTag(selection)}`)

  while (true) {
    const { model } = selection

    try {
      console.log(`[StreamChatGPT] Attempting ${modelLogTag(selection)} with JSON format...`)
      const response = await withTimeout(
        openai.responses.create({
          model,
          instructions,
          input,
          max_output_tokens: selection.complexity === 'heavy' ? 3000 : selection.complexity === 'fast' ? 1500 : 2000,
          text: { format: { type: 'json_object' } },
        }),
        { timeoutMs: selection.complexity === 'fast' ? 10000 : 15000 }
      )

      let content = extractResponseText(response)
      let tokens = response.usage?.total_tokens || 0

      // If empty with JSON format, retry same model without format constraint
      if (!content && canContinueProcessing(startTime, 5000)) {
        console.log(`[StreamChatGPT] Empty response from ${model}, retrying without JSON format...`)
        const retryResponse = await withTimeout(
          openai.responses.create({
            model,
            instructions,
            input,
            max_output_tokens: 3000,
          }),
          { timeoutMs: 12000 }
        )
        content = extractResponseText(retryResponse)
        tokens = retryResponse.usage?.total_tokens || tokens
      }

      if (content) {
        onChunk(content)
        console.log(`[StreamChatGPT] ✅ Success with ${modelLogTag(selection)} — ${content.length} chars, ${Date.now() - startTime}ms`)
        return tokens
      }

      console.warn(`[StreamChatGPT] ${model} returned empty content`)
      failedModels.add(model)
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      console.warn(`[StreamChatGPT] ${model} failed: ${errMsg}`)
      failedModels.add(model)
    }

    // ── Try next model in fallback chain ──
    if (!canContinueProcessing(startTime, 4000)) {
      console.error(`[StreamChatGPT] Timeout budget exhausted after ${Date.now() - startTime}ms. Tried: ${[...failedModels].join(', ')}`)
      break
    }

    const next = getNextFallbackModel(stepId, failedModels)
    if (!next) {
      console.error(`[StreamChatGPT] All models exhausted: ${[...failedModels].join(', ')}`)
      break
    }

    selection = next
    console.log(`[StreamChatGPT] 🔄 Switching to fallback: ${modelLogTag(selection)}`)
  }

  const totalTime = Date.now() - startTime
  throw new Error(
    `StreamChatGPT failed: all models exhausted (${[...failedModels].join(', ')}). ` +
    `Step: ${stepId}, elapsed: ${totalTime}ms`
  )
}
