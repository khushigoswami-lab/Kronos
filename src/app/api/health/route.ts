import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  let dbStatus = 'unknown'
  let dbError: string | null = null
  let memberColumns: string[] | null = null

  try {
    // Test basic DB connectivity
    await prisma.$queryRaw`SELECT 1`
    dbStatus = 'connected'

    // Test Member table query specifically
    type ColRow = { column_name: string }
    const cols = await prisma.$queryRaw<ColRow[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'Member'
      ORDER BY ordinal_position
    `
    memberColumns = cols.map((c) => c.column_name)
  } catch (err) {
    dbStatus = 'error'
    dbError = String(err)
  }

  return NextResponse.json({
    status: 'ok',
    db: dbStatus,
    dbError,
    memberColumns,
    timestamp: new Date().toISOString(),
  })
}
