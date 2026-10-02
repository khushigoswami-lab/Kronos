import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Production auth must never accept hardcoded backdoor passwords.
 * We exercise the authorize() logic by importing auth.ts with a mocked prisma.
 */

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  verifyPassword: vi.fn(),
  hashPassword: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: mocks.findUnique,
      create: mocks.create,
      update: mocks.update,
    },
    chapter: { findFirst: vi.fn(), findUnique: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn().mockResolvedValue([]) },
    chapterDesignation: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock("@/lib/auth-utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth-utils")>();
  return {
    ...actual,
    verifyPassword: mocks.verifyPassword,
    hashPassword: mocks.hashPassword,
  };
});

vi.mock("@/lib/billing-settings", () => ({
  getPlatformSettings: vi.fn().mockResolvedValue({ gracePeriodDays: 7 }),
}));

vi.mock("@/lib/seat-limit", () => ({
  checkChapterSeatLimit: vi.fn().mockResolvedValue({
    seatLimitExceeded: false,
    seatWarningActive: false,
    seatWarningDaysLeft: null,
    graceLimit: 3,
    activeMemberCount: 0,
    seatCeiling: null,
  }),
}));

vi.mock("@/lib/auth.config", () => ({
  authConfig: {
    providers: [],
    callbacks: {},
    pages: { signIn: "/login" },
    session: { strategy: "jwt" },
  },
}));

// NextAuth factory — capture authorize from Credentials provider
let capturedAuthorize: ((credentials: Record<string, unknown>) => Promise<unknown>) | null =
  null;

vi.mock("next-auth", () => ({
  default: (config: {
    providers: Array<{ options?: { authorize?: typeof capturedAuthorize } }>;
  }) => {
    const provider = config.providers[0];
    capturedAuthorize = provider?.options?.authorize ?? null;
    return {
      handlers: {},
      signIn: vi.fn(),
      signOut: vi.fn(),
      auth: vi.fn(),
    };
  },
  CredentialsSignin: class CredentialsSignin extends Error {
    code = "credentials";
  },
}));

vi.mock("next-auth/providers/credentials", () => ({
  default: (options: { authorize?: typeof capturedAuthorize }) => ({
    options,
  }),
}));

describe("P0 auth backdoor removal", () => {
  beforeEach(async () => {
    vi.resetModules();
    capturedAuthorize = null;
    process.env.NEXTAUTH_SECRET = "unit-test-secret-value";
    mocks.findUnique.mockReset();
    mocks.create.mockReset();
    mocks.update.mockReset();
    mocks.verifyPassword.mockReset();
    mocks.hashPassword.mockReset();
    await import("@/lib/auth");
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("does not auto-create users for fixed admin emails", async () => {
    mocks.findUnique.mockResolvedValue(null);
    expect(capturedAuthorize).toBeTruthy();
    const result = await capturedAuthorize!({
      email: "admin@bni-tlr.com",
      password: "Admin123!",
    });
    expect(result).toBeNull();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("does not authenticate via hardcoded passwords when hash mismatches", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "u1",
      email: "admin@bni-tlr.com",
      passwordHash: "hashed",
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      chapterId: null,
      chapter: null,
      firstName: "A",
      lastName: "B",
      memberId: null,
    });
    mocks.verifyPassword.mockResolvedValue(false);

    const result = await capturedAuthorize!({
      email: "admin@bni-tlr.com",
      password: "Admin123!",
    });
    expect(result).toBeNull();
    expect(mocks.hashPassword).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not reactivate an inactive account after a correct password", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "u-inactive",
      email: "inactive@bni-tlr.com",
      passwordHash: "hashed",
      role: "CHAPTER_ADMIN",
      status: "INACTIVE",
      chapterId: "chapter-a",
      chapter: { slug: "chapter-a" },
      firstName: "Inactive",
      lastName: "Admin",
      memberId: null,
      allowedPages: [],
    });
    mocks.verifyPassword.mockResolvedValue(true);

    const result = await capturedAuthorize!({
      email: "inactive@bni-tlr.com",
      password: "correct-password",
    });

    expect(result).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
