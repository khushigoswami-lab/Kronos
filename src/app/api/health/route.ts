import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const detail = searchParams.get('detail') === 'true'

  try {
    await prisma.$queryRaw`SELECT 1`

    if (detail) {
      type ColRow = { column_name: string }
      const cols = await prisma.$queryRaw<ColRow[]>`
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'Member'
        ORDER BY ordinal_position
      `
      return NextResponse.json({
        status: 'ok',
        db: 'connected',
        memberColumns: cols.map((c) => c.column_name),
        timestamp: new Date().toISOString(),
      })
    }

    return NextResponse.json({ status: 'ok', db: 'connected', version: process.env.IMAGE_TAG || 'dev' })
  } catch (err) {
    return NextResponse.json(
      { status: 'error', db: 'error', error: String(err) },
      { status: 503 }
    )
  }
}
