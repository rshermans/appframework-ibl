// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const upsert = vi.fn()
const update = vi.fn()
const create = vi.fn()
vi.mock('@/lib/db', () => ({ prisma: { project: { upsert, update }, projectInteraction: { create } } }))
vi.mock('@/lib/auth', () => ({ auth: async () => ({ user: { id: 'user-1' } }) }))

const post = async (body: unknown) => {
  const { POST } = await import('@/app/api/events/route')
  return POST(new Request('http://x/api/events', { method: 'POST', body: JSON.stringify(body) }))
}
const event = { projectId: 'p1', stepId: 'step2_search_design', stage: 1, name: 'concept_decided', props: { decision: 'accepted', note: 'x y' }, userId: 'someone-else', aiConsentAccepted: true }

beforeEach(() => { vi.clearAllMocks(); upsert.mockResolvedValue({ id: 'p1', userId: null }) })

describe('POST /api/events', () => {
  it('stores the event under the signed-in user without touching the project topic', async () => {
    expect((await post(event)).status).toBe(200)
    expect(upsert.mock.calls[0][0].update).toEqual({})
    expect(update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { userId: 'user-1' } })
    expect(create.mock.calls[0][0].data).toMatchObject({ userInput: '', aiOutput: '', metadata: { eventType: 'concept_decided', decision: 'accepted' } })
    expect(create.mock.calls[0][0].data.metadata.note).toBeUndefined()
  })

  it('refuses unknown events and missing consent', async () => {
    expect((await post({ ...event, name: 'anything' })).status).toBe(400)
    expect((await post({ ...event, aiConsentAccepted: false })).status).toBe(403)
    expect(create).not.toHaveBeenCalled()
  })
})
