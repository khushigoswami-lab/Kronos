import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { authorizePlatformAction } from '@/lib/authorization/chapter-action'
import { getDeployedBuildVersion } from '@/lib/deployed-build-version'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const detail = searchParams.get('detail') === 'true'

  try {
    if (detail) {
      const authorization = await authorizePlatformAction(
        await auth(),
        'health.diagnostics',
      )
      if (!authorization.ok) return authorization.response
    }

    await prisma.$queryRaw`SELECT 1`

    if (detail) {
      const [memberCount, activeJobs, recentHistory, chapters] = await Promise.all([
        prisma.member.count(),
        prisma.bniFetchJob.findMany({
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            triggerType: true,
            reportTypes: true,
            status: true,
            attempts: true,
            lastError: true,
            createdAt: true,
            startedAt: true,
            completedAt: true,
          },
        }),
        prisma.bniFetchHistory.findMany({
          orderBy: { completedAt: 'desc' },
          take: 10,
          select: {
            reportType: true,
            success: true,
            errorMessage: true,
            durationMs: true,
            completedAt: true,
          },
        }),
        prisma.chapter.findMany({
          select: {
            id: true,
            name: true,
            slug: true,
            bniCredential: {
              select: {
                isValidated: true,
                validationStatus: true,
                validationError: true,
              },
            },
          },
        }),
      ]);

      return NextResponse.json({
        status: 'ok',
        db: 'connected',
        memberCount,
        activeJobs: activeJobs.map(({ lastError, ...job }) => ({
          ...job,
          hasLastError: Boolean(lastError),
        })),
        recentHistory: recentHistory.map(({ errorMessage, ...history }) => ({
          ...history,
          hasError: Boolean(errorMessage),
        })),
        chapters: chapters.map(({ bniCredential, ...chapter }) => ({
          ...chapter,
          bniCredential: bniCredential
            ? {
                isValidated: bniCredential.isValidated,
                validationStatus: bniCredential.validationStatus,
                hasValidationError: Boolean(bniCredential.validationError),
              }
            : null,
        })),
        timestamp: new Date().toISOString(),
      });
    }

    return NextResponse.json({ status: 'ok', db: 'connected', version: getDeployedBuildVersion() })
  } catch {
    return NextResponse.json(
      { status: 'error', db: 'error' },
      { status: 503 }
    )
  }
}
