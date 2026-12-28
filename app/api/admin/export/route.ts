import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { ADMIN_COOKIE, verifyAdminToken } from '@/lib/adminAuth'
import { buildInteractionsCsv } from '@/lib/adminExport'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!verifyAdminToken(cookies().get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: 'Admin sign-in required' }, { status: 401 })
  }
  try {
    const interactions = await prisma.projectInteraction.findMany({
      orderBy: { createdAt: 'asc' },
      include: { project: { select: { userId: true } } },
    })
    const csv = buildInteractionsCsv(interactions.map((i) => ({ ...i, userId: i.project.userId })))
    return new NextResponse('\uFEFF' + csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ibl-interacoes-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('[admin/export] failed', error)
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 503 })
  }
}
