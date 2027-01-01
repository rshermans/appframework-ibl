import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { auth } from '@/lib/auth'
import { isEventName, sanitizeProps } from '@/lib/events'

const SAFE_ID = /^[A-Za-z0-9_.-]{1,64}$/

/** Records one learning-path event. No AI call and no free text (see lib/events.ts). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const projectId = String(body?.projectId ?? '')
  const stepId = String(body?.stepId ?? '')
  const name = body?.name
  const stage = Number(body?.stage)

  if (body?.aiConsentAccepted !== true) return NextResponse.json({ ok: false }, { status: 403 })
  if (!SAFE_ID.test(projectId) || !SAFE_ID.test(stepId) || !isEventName(name) || ![1, 2, 3].includes(stage)) {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  try {
    // The identity comes from the session cookie, never from the request body.
    const userId = await auth()
      .then((session) => (session?.user as { id?: string } | undefined)?.id)
      .catch(() => undefined)

    // Topic and current step belong to the AI routes: an event must not overwrite them.
    const project = await prisma.project.upsert({
      where: { id: projectId },
      update: {},
      create: { id: projectId, topic: 'Untitled project', stage, step: stepId, userId },
    })
    if (userId && !project.userId) await prisma.project.update({ where: { id: projectId }, data: { userId } })

    await prisma.projectInteraction.create({
      data: {
        projectId,
        stage,
        stepId,
        stepLabel: name,
        userInput: '',
        aiOutput: '',
        sessionId: SAFE_ID.test(String(body?.sessionId ?? '')) ? String(body.sessionId) : undefined,
        metadata: { eventType: name, ...sanitizeProps(name, body?.props) } as Prisma.InputJsonValue,
      },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[events] not saved:', error instanceof Error ? error.message : error)
    return NextResponse.json({ ok: false }, { status: 503 })
  }
}
