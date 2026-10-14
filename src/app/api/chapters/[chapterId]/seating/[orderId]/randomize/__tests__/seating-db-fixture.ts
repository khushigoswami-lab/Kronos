import type { Assignment } from "@/lib/seating/randomize";
import type { SeatingLayout } from "@/types/seating";

export const CHAPTER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const ORDER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const M1 = "11111111-1111-4111-8111-111111111111";
export const M2 = "22222222-2222-4222-8222-222222222222";
export const M3 = "33333333-3333-4333-8333-333333333333";
export const ROLE = "44444444-4444-4444-8444-444444444444";
export const VERSION = "2026-10-02T10:00:00.000Z";

type MemberRow = {
  id: string; chapterId: string; status: string;
  firstName: string; lastName: string; email: string;
  removedByAdminAt?: Date | null;
};
type OrderRow = {
  id: string; chapterId: string; status: "DRAFT" | "PUBLISHED";
  monthLabel: string | null; publishedAt: Date | null; publishedBy: string | null;
  createdAt: Date; updatedAt: Date;
};
type RoleRow = { id: string; chapterId: string; isActive: boolean; allowMultiple: boolean; name: string; slug: string };
type DesignationRow = { memberId: string; roleDefinitionId: string; chapterId: string };
type Query = { where: Record<string, unknown>; include?: unknown; select?: unknown };

export function assignment(seatNumber: number, memberId: string | null, overrides: Partial<Assignment> = {}): Assignment {
  return { seatNumber, memberId, assignmentType: "FREE", roleDefinitionId: null, isVisitorAnchor: false, ...overrides };
}

function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, wanted]) => {
    if (wanted instanceof Date) return row[key] instanceof Date && (row[key] as Date).getTime() === wanted.getTime();
    if (wanted && typeof wanted === "object" && "in" in wanted) return (wanted.in as unknown[]).includes(row[key]);
    // Omitted fixture flags have the same nullable default as real Member rows.
    return (key === "removedByAdminAt" ? row[key] ?? null : row[key]) === wanted;
  });
}

/** An in-memory DB boundary; routes and shared validation remain real. */
export function createSeatingFixture() {
  const state = {
    order: {
      id: ORDER, chapterId: CHAPTER, status: "DRAFT", monthLabel: "October 2026",
      publishedAt: null, publishedBy: null, createdAt: new Date(VERSION), updatedAt: new Date(VERSION),
    } as OrderRow | null,
    assignments: [assignment(1, M1)],
    publishedOrders: [] as Array<OrderRow & { assignments: Assignment[] }>,
    roster: [
      { id: M1, chapterId: CHAPTER, status: "ACTIVE", firstName: "Alice", lastName: "Alpha", email: "alice@example.com" },
      { id: M2, chapterId: CHAPTER, status: "ACTIVE", firstName: "Bob", lastName: "Beta", email: "bob@example.com" },
      { id: M3, chapterId: CHAPTER, status: "ACTIVE", firstName: "Cara", lastName: "Gamma", email: "cara@example.com" },
    ] as MemberRow[],
    roles: [{ id: ROLE, chapterId: CHAPTER, isActive: true, allowMultiple: false, name: "President", slug: "president" }] as RoleRow[],
    designations: [{ memberId: M2, roleDefinitionId: ROLE, chapterId: CHAPTER }] as DesignationRow[],
    layout: { ltSeats: 3, innerPerSide: 1, middlePerSide: 0, outerPerSide: 0 } as SeatingLayout,
    avoidancePairs: [] as { memberAId: string; memberBId: string }[],
  };
  let transactionCount = 0;
  let beforeTransaction: ((count: number) => void) | undefined;

  function resolvedOrder() {
    if (!state.order) return null;
    return {
      ...state.order,
      assignments: state.assignments.map((a, index) => ({
        ...a, id: `assignment-${index}`, orderId: ORDER,
        member: state.roster.find(m => m.id === a.memberId) ?? null,
        roleDefinition: state.roles.find(r => r.id === a.roleDefinitionId) ?? null,
      })).sort((a, b) => a.seatNumber - b.seatNumber),
    };
  }

  const client = {
    $queryRaw: async () => [{ id: CHAPTER }],
    seatingOrder: {
      findUnique: async ({ where }: Query) => {
        if (state.order && matches(state.order, where)) return resolvedOrder();
        const published = state.publishedOrders.find(order => matches(order, where));
        return published ? { ...published, assignments: published.assignments.map(a => ({ ...a,
          member: state.roster.find(m => m.id === a.memberId) ?? null,
          roleDefinition: state.roles.find(r => r.id === a.roleDefinitionId) ?? null,
        })) } : null;
      },
      updateMany: async ({ where, data }: Query & { data: Partial<OrderRow> }) => {
        if (!state.order || !matches(state.order, where)) return { count: 0 };
        state.order = { ...state.order, ...data };
        return { count: 1 };
      },
      update: async ({ where, data }: Query & { data: Partial<OrderRow> & { assignments?: { create: Assignment[] } } }) => {
        if (!state.order || !matches(state.order, where)) throw new Error("Missing order");
        const { assignments, ...orderData } = data;
        state.order = { ...state.order, ...orderData, updatedAt: orderData.updatedAt ?? new Date(Date.now()) };
        if (assignments) state.assignments.push(...assignments.create.map(a => ({ ...a })));
        return resolvedOrder();
      },
    },
    seatingAssignment: {
      deleteMany: async () => { const count = state.assignments.length; state.assignments = []; return { count }; },
      createMany: async ({ data }: { data: Assignment[] }) => {
        state.assignments.push(...data.map(a => ({
          seatNumber: a.seatNumber, assignmentType: a.assignmentType,
          memberId: a.memberId, roleDefinitionId: a.roleDefinitionId, isVisitorAnchor: a.isVisitorAnchor,
        })));
        return { count: data.length };
      },
      update: async ({ where, data }: Query & { data: Partial<Assignment> }) => {
        const key = where.orderId_seatNumber as { seatNumber: number } | undefined;
        const index = key ? state.assignments.findIndex(a => a.seatNumber === key.seatNumber) : -1;
        if (index < 0) throw new Error("Missing assignment");
        state.assignments[index] = { ...state.assignments[index], ...data };
        return state.assignments[index];
      },
    },
    member: { findMany: async ({ where }: Query) => state.roster.filter(m => matches(m, where)) },
    roleDefinition: { findMany: async ({ where }: Query) => state.roles.filter(r => matches(r, where)).map(r => ({
      ...r,
      designations: state.designations.filter(d => d.roleDefinitionId === r.id).map(d => ({ ...d, member: state.roster.find(m => m.id === d.memberId) })),
    })) },
    chapterDesignation: { findFirst: async ({ where }: Query) => {
      const { member, roleDefinition, ...designationWhere } = where;
      return state.designations.find(d => {
        const holder = state.roster.find(m => m.id === d.memberId);
        const role = state.roles.find(r => r.id === d.roleDefinitionId);
        return matches(d, designationWhere)
          && (!member || (holder && matches(holder, member as Record<string, unknown>)))
          && (!roleDefinition || (role && matches(role, roleDefinition as Record<string, unknown>)));
      }) ?? null;
    }, findMany: async ({ where }: Query) => {
      const { member, ...designationWhere } = where;
      return state.designations.filter(d => matches(d, designationWhere)).map(d => ({
        ...d, member: state.roster.find(m => m.id === d.memberId),
      })).filter(d => !member || (d.member && matches(d.member, member as Record<string, unknown>)));
    } },
    seatingAvoidancePair: { findMany: async () => state.avoidancePairs },
    seatingLayoutDefaults: { findUnique: async () => state.layout },
    $transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> => {
      beforeTransaction?.(++transactionCount);
      const snapshot = structuredClone(state);
      try { return await run(client); }
      catch (error) { Object.assign(state, snapshot); throw error; }
    },
  };

  return { state, client, beforeTransaction: (hook: (count: number) => void) => { beforeTransaction = hook; } };
}
