import { isProtectedAssignmentRole } from "./protected-assignment-roles";
import { lockLiveAssignmentAuthority } from "./live-assignment-authority";

export type DesignationScope =
  | Readonly<{ kind: "CHAPTER"; chapterId: string }>
  | Readonly<{ kind: "MEMBER"; chapterId: string; memberId: string }>;

export type CurrentChapterDesignation = Readonly<{
  id: string;
  chapterId: string;
  memberId: string;
  roleDefinitionId: string;
  title: string | null;
  isPrimary: boolean;
  order: number;
}>;

export type DesiredChapterDesignation = Readonly<{
  /** Required for existing rows from the current DTO; omitted only for a new row or legacy exact-title compatibility. */
  id?: string;
  memberId: string;
  roleDefinitionId: string;
  title?: string | null;
  isPrimary: boolean;
  order: number;
}>;

export type ReconcileRole = Readonly<{
  id: string;
  chapterId: string;
  name: string;
  slug: string;
  isActive: boolean;
}>;

type AssignmentSnapshot = Readonly<{
  designationId: string | null;
  memberId: string;
  roleDefinitionId: string;
  title: string | null;
  isPrimary: boolean;
  order: number;
}>;

export type RoleAssignmentEventIntent = Readonly<{
  type: "ADD" | "UPDATE" | "REMOVE";
  chapterId: string;
  designationId: string | null;
  memberId: string;
  role: Pick<ReconcileRole, "id" | "name" | "slug">;
  before: AssignmentSnapshot | null;
  after: AssignmentSnapshot | null;
}>;

export type ChapterDesignationReconcilePlan = Readonly<{
  unchanged: readonly CurrentChapterDesignation[];
  creates: readonly DesiredChapterDesignation[];
  updates: readonly Readonly<{ id: string; before: CurrentChapterDesignation; after: DesiredChapterDesignation }>[];
  removals: readonly CurrentChapterDesignation[];
  events: readonly RoleAssignmentEventIntent[];
}>;

export class ChapterDesignationReconcileError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
    this.name = "ChapterDesignationReconcileError";
  }
}

function normalizedTitle(value: string | null | undefined): string | null {
  return value ?? null;
}

/**
 * Existing designations are reconciled by their exact row ID. During the
 * bounded legacy overlap only, an id-less request can resolve one exact
 * member/role/normalized-title tuple; title is therefore part of that legacy
 * matching identity and never a fuzzy human-name match.
 */
function assignmentIdentity(value: Pick<CurrentChapterDesignation | DesiredChapterDesignation, "memberId" | "roleDefinitionId" | "title">): string {
  return `${value.memberId}\u0000${value.roleDefinitionId}\u0000${normalizedTitle(value.title) ?? ""}`;
}

function holderIdentity(value: Pick<CurrentChapterDesignation | DesiredChapterDesignation, "memberId" | "roleDefinitionId">): string {
  return `${value.memberId}\u0000${value.roleDefinitionId}`;
}

function inScope(scope: DesignationScope, row: { chapterId: string; memberId: string }): boolean {
  return row.chapterId === scope.chapterId && (scope.kind === "CHAPTER" || row.memberId === scope.memberId);
}

function snapshot(value: CurrentChapterDesignation | DesiredChapterDesignation, designationId: string | null): AssignmentSnapshot {
  return {
    designationId,
    memberId: value.memberId,
    roleDefinitionId: value.roleDefinitionId,
    title: normalizedTitle(value.title),
    isPrimary: value.isPrimary,
    order: value.order,
  };
}

function roleSnapshot(role: Pick<ReconcileRole, "id" | "name" | "slug">): Pick<ReconcileRole, "id" | "name" | "slug"> {
  return { id: role.id, name: role.name, slug: role.slug };
}

function sameAssignment(before: CurrentChapterDesignation, after: DesiredChapterDesignation): boolean {
  return before.memberId === after.memberId
    && before.roleDefinitionId === after.roleDefinitionId
    && normalizedTitle(before.title) === normalizedTitle(after.title)
    && before.isPrimary === after.isPrimary
    && before.order === after.order;
}

/**
 * Plans an exact-ID scoped reconciliation. Persistence (including append-only
 * events) is deliberately separate so the caller can lock and validate all
 * owned member/role rows in one transaction before applying this plan.
 */
export function reconcileChapterDesignations(input: Readonly<{
  scope: DesignationScope;
  existing: readonly CurrentChapterDesignation[];
  desired: readonly DesiredChapterDesignation[];
  ownedMemberIds: readonly string[];
  activeOwnedMemberIds: readonly string[];
  roles: readonly ReconcileRole[];
}>): ChapterDesignationReconcilePlan {
  const ownedMembers = new Set(input.ownedMemberIds);
  const activeOwnedMembers = new Set(input.activeOwnedMemberIds);
  const roles = new Map(input.roles.map((role) => [role.id, role]));
  const scopedExisting = input.existing.filter((row) => inScope(input.scope, row));
  const currentById = new Map<string, CurrentChapterDesignation>();
  const currentByIdentity = new Map<string, CurrentChapterDesignation[]>();
  const currentByHolder = new Map<string, CurrentChapterDesignation[]>();

  for (const row of scopedExisting) {
    if (currentById.has(row.id)) {
      throw new ChapterDesignationReconcileError("Existing assignments contain a duplicate designation ID.");
    }
    currentById.set(row.id, row);
    const identity = assignmentIdentity(row);
    currentByIdentity.set(identity, [...(currentByIdentity.get(identity) ?? []), row]);
    const holder = holderIdentity(row);
    currentByHolder.set(holder, [...(currentByHolder.get(holder) ?? []), row]);
  }

  const desiredByExistingId = new Map<string, DesiredChapterDesignation>();
  const desiredWithoutId: DesiredChapterDesignation[] = [];
  for (const desired of input.desired) {
    const candidate = { ...desired, title: normalizedTitle(desired.title), chapterId: input.scope.chapterId };
    if (!inScope(input.scope, candidate)) {
      throw new ChapterDesignationReconcileError("A member-scoped reconciliation may only change its selected member.");
    }
    const normalized = { ...desired, title: normalizedTitle(desired.title) };
    if (normalized.id) {
      if (desiredByExistingId.has(normalized.id)) {
        throw new ChapterDesignationReconcileError("A desired designation ID may appear only once.");
      }
      const existing = currentById.get(normalized.id);
      if (!existing) {
        throw new ChapterDesignationReconcileError("An existing designation ID must belong to the selected chapter and scope.");
      }
      if (existing.memberId !== normalized.memberId || existing.roleDefinitionId !== normalized.roleDefinitionId) {
        throw new ChapterDesignationReconcileError("A designation ID cannot be reassigned to another member or role.");
      }
      desiredByExistingId.set(normalized.id, normalized);
      continue;
    }
    desiredWithoutId.push(normalized);
  }

  const validateExistingWrite = (existing: CurrentChapterDesignation, desired: DesiredChapterDesignation) => {
    const role = roles.get(existing.roleDefinitionId);
    if (!role || role.chapterId !== input.scope.chapterId) {
      throw new ChapterDesignationReconcileError("Every assignment must reference an active role in the selected chapter.");
    }
    if (!ownedMembers.has(existing.memberId)) {
      throw new ChapterDesignationReconcileError("Every assignment member must belong to the selected chapter.");
    }
    if (!role.isActive) {
      if (!sameAssignment(existing, desired)) {
        throw new ChapterDesignationReconcileError("Inactive role assignments are readonly; reactivate the role before changing holders.");
      }
    } else if (!sameAssignment(existing, { ...desired, order: existing.order }) && !activeOwnedMembers.has(existing.memberId)) {
      // Reordering active holders renumbers retained inactive rows too. Only
      // order may change; identity, title and primary status remain readonly.
      throw new ChapterDesignationReconcileError("Inactive member assignments are readonly; reactivate the member before changing them.");
    }
  };

  for (const [id, desired] of desiredByExistingId) {
    const existing = currentById.get(id);
    if (!existing) throw new ChapterDesignationReconcileError("Existing designation metadata is unavailable.");
    validateExistingWrite(existing, desired);
  }

  const creates: DesiredChapterDesignation[] = [];
  const desiredCreateIdentities = new Set<string>();
  for (const desired of desiredWithoutId) {
    const identity = assignmentIdentity(desired);
    const exactMatches = currentByIdentity.get(identity) ?? [];
    if (exactMatches.length > 1) {
      throw new ChapterDesignationReconcileError("Legacy designation matching is ambiguous. Reload the current assignment IDs.");
    }
    if (exactMatches.length === 1) {
      const existing = exactMatches[0];
      if (desiredByExistingId.has(existing.id)) {
        throw new ChapterDesignationReconcileError("A desired designation may appear only once.");
      }
      validateExistingWrite(existing, desired);
      desiredByExistingId.set(existing.id, desired);
      continue;
    }
    const sameHolder = currentByHolder.get(holderIdentity(desired)) ?? [];
    if (sameHolder.length && sameHolder.some((row) => !desiredByExistingId.has(row.id))) {
      throw new ChapterDesignationReconcileError("A title change for an existing holder requires its designation ID.");
    }
    const role = roles.get(desired.roleDefinitionId);
    if (!role || role.chapterId !== input.scope.chapterId || !role.isActive) {
      throw new ChapterDesignationReconcileError("Every new assignment must reference an active role in the selected chapter.");
    }
    if (!ownedMembers.has(desired.memberId)) {
      throw new ChapterDesignationReconcileError("Every assignment member must belong to the selected chapter.");
    }
    if (!activeOwnedMembers.has(desired.memberId)) {
      throw new ChapterDesignationReconcileError("Every new assignment member must be active in the selected chapter.");
    }
    if (desiredCreateIdentities.has(identity)) {
      throw new ChapterDesignationReconcileError("A new assignment may appear only once for the same member, role, and title.");
    }
    desiredCreateIdentities.add(identity);
    creates.push(desired);
  }

  const unchanged: CurrentChapterDesignation[] = [];
  const updates: Array<{ id: string; before: CurrentChapterDesignation; after: DesiredChapterDesignation }> = [];
  const removals: CurrentChapterDesignation[] = [];
  const events: RoleAssignmentEventIntent[] = [];

  for (const [id, desired] of desiredByExistingId) {
    const existing = currentById.get(id);
    if (!existing) throw new ChapterDesignationReconcileError("Existing designation metadata is unavailable.");
    const role = roles.get(existing.roleDefinitionId);
    if (!role) throw new ChapterDesignationReconcileError("Role metadata is unavailable for a requested assignment.");
    if (sameAssignment(existing, desired)) {
      unchanged.push(existing);
    } else {
      updates.push({ id: existing.id, before: existing, after: desired });
      events.push({
        type: "UPDATE",
        chapterId: input.scope.chapterId,
        designationId: existing.id,
        memberId: desired.memberId,
        role: roleSnapshot(role),
        before: snapshot(existing, existing.id),
        after: snapshot(desired, existing.id),
      });
    }
  }

  for (const desired of creates) {
    const role = roles.get(desired.roleDefinitionId);
    if (!role) throw new ChapterDesignationReconcileError("Role metadata is unavailable for a requested assignment.");
    events.push({
      type: "ADD",
      chapterId: input.scope.chapterId,
      designationId: null,
      memberId: desired.memberId,
      role: roleSnapshot(role),
      before: null,
      after: snapshot(desired, null),
    });
  }

  for (const existing of scopedExisting) {
    if (desiredByExistingId.has(existing.id)) continue;
    const role = roles.get(existing.roleDefinitionId);
    if (!role) {
      throw new ChapterDesignationReconcileError("Role metadata is unavailable for an existing assignment; preserve it until metadata is repaired.");
    }
    if (!role.isActive) {
      unchanged.push(existing);
      continue;
    }
    removals.push(existing);
    events.push({
      type: "REMOVE",
      chapterId: input.scope.chapterId,
      designationId: existing.id,
      memberId: existing.memberId,
      role: roleSnapshot(role),
      before: snapshot(existing, existing.id),
      after: null,
    });
  }

  return { unchanged, creates, updates, removals, events };
}

/**
 * Bounded lifecycle helper for an exact local role ID. It deliberately avoids
 * revalidating or rewriting unrelated historical assignment rows, including
 * rows whose role/member has since become inactive. It is for an explicitly
 * authorized assignment-removal flow only: role deactivation and deletion
 * retain holders and must not use this planner.
 */
export function reconcileExactRoleRemoval(input: Readonly<{
  chapterId: string;
  role: Readonly<Pick<ReconcileRole, "id" | "chapterId" | "name" | "slug">>;
  existing: readonly CurrentChapterDesignation[];
}>): ChapterDesignationReconcilePlan {
  if (input.role.chapterId !== input.chapterId) {
    throw new ChapterDesignationReconcileError("The role to remove must belong to the selected chapter.");
  }
  const unchanged: CurrentChapterDesignation[] = [];
  const removals: CurrentChapterDesignation[] = [];
  const events: RoleAssignmentEventIntent[] = [];
  for (const row of input.existing) {
    if (row.chapterId !== input.chapterId) continue;
    if (row.roleDefinitionId !== input.role.id) {
      unchanged.push(row);
      continue;
    }
    removals.push(row);
    events.push({
      type: "REMOVE",
      chapterId: input.chapterId,
      designationId: row.id,
      memberId: row.memberId,
      role: roleSnapshot(input.role),
      before: snapshot(row, row.id),
      after: null,
    });
  }
  return { unchanged, creates: [], updates: [], removals, events };
}

type ChapterDesignationTransaction = Prisma.TransactionClient;

type LockedDesignation = CurrentChapterDesignation;

function designationIdentity(memberId: string, roleDefinitionId: string, title: string | null | undefined): string {
  return `${memberId}\u0000${roleDefinitionId}\u0000${normalizedTitle(title) ?? ""}`;
}

function sameChapterId(rows: readonly CurrentChapterDesignation[], chapterId: string): boolean {
  return rows.every((row) => row.chapterId === chapterId);
}

/**
 * Persists a plan that was prepared from chapter rows already locked by the
 * caller. This supports lifecycle callers that must retain unrelated legacy
 * rows while removing one exact role. It has no authority parsing surface.
 */
export async function applyChapterDesignationPlan(
  tx: ChapterDesignationTransaction,
  plan: ChapterDesignationReconcilePlan,
  input: Readonly<{ actorUserId: string; requestId: string | null }>,
): Promise<void> {
  const affected = [...plan.unchanged, ...plan.removals, ...plan.updates.map((update) => update.before)];
  const chapterId = affected[0]?.chapterId ?? plan.events[0]?.chapterId;
  if (!chapterId || !sameChapterId(affected, chapterId) || plan.events.some((event) => event.chapterId !== chapterId)) {
    throw new ChapterDesignationReconcileError("A designation reconciliation plan must affect exactly one chapter.");
  }

  const createdByIdentity = new Map<string, string>();
  for (const create of plan.creates) {
    const created = await tx.chapterDesignation.create({
      data: {
        chapterId,
        memberId: create.memberId,
        roleDefinitionId: create.roleDefinitionId,
        title: normalizedTitle(create.title),
        isPrimary: create.isPrimary,
        order: create.order,
        updatedBy: input.actorUserId,
      },
      select: { id: true },
    });
    createdByIdentity.set(designationIdentity(create.memberId, create.roleDefinitionId, create.title), created.id);
  }
  for (const update of plan.updates) {
    await tx.chapterDesignation.update({
      where: { id: update.id },
      data: {
        title: normalizedTitle(update.after.title),
        isPrimary: update.after.isPrimary,
        order: update.after.order,
        updatedBy: input.actorUserId,
      },
    });
  }
  for (const removal of plan.removals) {
    await tx.chapterDesignation.delete({ where: { id: removal.id } });
  }
  if (plan.events.length) {
    await tx.roleAssignmentEvent.createMany({
      data: plan.events.map((event) => {
        const createdDesignationId = event.type === "ADD"
          ? createdByIdentity.get(designationIdentity(event.memberId, event.role.id, event.after?.title))
          : undefined;
        if (event.type === "ADD" && !createdDesignationId) {
          throw new ChapterDesignationReconcileError("A new assignment event has no created designation ID.");
        }
        const after = createdDesignationId && event.after
          ? { ...event.after, designationId: createdDesignationId }
          : event.after;
        return {
          chapterId: event.chapterId,
          roleId: event.role.id,
          memberId: event.memberId,
          designationId: createdDesignationId ?? event.designationId,
          eventType: event.type,
          roleName: event.role.name,
          roleSlug: event.role.slug,
          beforeJson: event.before ? event.before as Prisma.InputJsonValue : Prisma.DbNull,
          afterJson: after ? after as Prisma.InputJsonValue : Prisma.DbNull,
          actorUserId: input.actorUserId,
          requestId: input.requestId,
        };
      }),
    });
  }
}

async function lockChapter(tx: ChapterDesignationTransaction, chapterId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`;
  if (rows.length !== 1) throw new ChapterDesignationReconcileError("Selected chapter no longer exists.");
}

async function lockScopedDesignations(tx: ChapterDesignationTransaction, scope: DesignationScope): Promise<LockedDesignation[]> {
  if (scope.kind === "MEMBER") {
    return tx.$queryRaw<LockedDesignation[]>`
      SELECT "id", "chapterId", "memberId", "roleDefinitionId", "title", "isPrimary", "order"
      FROM "ChapterDesignation"
      WHERE "chapterId" = ${scope.chapterId} AND "memberId" = ${scope.memberId}
      FOR UPDATE`;
  }
  return tx.$queryRaw<LockedDesignation[]>`
    SELECT "id", "chapterId", "memberId", "roleDefinitionId", "title", "isPrimary", "order"
    FROM "ChapterDesignation" WHERE "chapterId" = ${scope.chapterId} FOR UPDATE`;
}

/** Reads an exact scope after its chapter and designation rows are locked. */
export async function lockAndReadChapterDesignationScope(
  tx: ChapterDesignationTransaction,
  scope: DesignationScope,
): Promise<readonly CurrentChapterDesignation[]> {
  await lockChapter(tx, scope.chapterId);
  return lockScopedDesignations(tx, scope);
}

async function lockRoles(
  tx: ChapterDesignationTransaction,
  chapterId: string,
  roleIds: readonly string[],
): Promise<ReconcileRole[]> {
  if (roleIds.length === 0) return [];
  return tx.$queryRaw<ReconcileRole[]>`
    SELECT "id", "chapterId", "name", "slug", "isActive"
    FROM "RoleDefinition"
    WHERE "chapterId" = ${chapterId} AND "id" IN (${Prisma.join([...roleIds])})
    FOR UPDATE`;
}

type LockedOwnedMember = Readonly<{ id: string; status: "ACTIVE" | "INACTIVE" | "ON_LEAVE" }>;

async function lockOwnedMembers(
  tx: ChapterDesignationTransaction,
  chapterId: string,
  memberIds: readonly string[],
): Promise<LockedOwnedMember[]> {
  if (memberIds.length === 0) return [];
  return tx.$queryRaw<LockedOwnedMember[]>`
    SELECT "id", "status" FROM "Member"
    WHERE "chapterId" = ${chapterId}
      AND "id" IN (${Prisma.join([...memberIds])})
    FOR UPDATE`;
}

async function requireActiveActor(tx: ChapterDesignationTransaction, actorUserId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User" WHERE "id" = ${actorUserId} AND "status" = 'ACTIVE'::"UserStatus" FOR UPDATE`;
  if (rows.length !== 1) throw new ChapterDesignationReconcileError("An active audit actor is required.");
}

/**
 * Locks the selected chapter before reading, then validates only desired
 * assignment IDs as active local rows. Existing historical rows stay intact
 * unless the caller explicitly omits them from this scoped desired state.
 */
export async function applyChapterDesignationReconciliation(
  tx: ChapterDesignationTransaction,
  input: Readonly<{
    scope: DesignationScope;
    desired: readonly DesiredChapterDesignation[];
    actorUserId: string;
    requestId: string | null;
    /** Set from the live roles.manage proof, never from request data. */
    canManageProtectedRoles?: boolean;
  }>,
): Promise<ChapterDesignationReconcilePlan> {
  await lockChapter(tx, input.scope.chapterId);
  if (input.canManageProtectedRoles === undefined) await requireActiveActor(tx, input.actorUserId);
  const canManageProtectedRoles = input.canManageProtectedRoles === undefined
    ? true : await lockLiveAssignmentAuthority(tx, input.scope.chapterId, input.actorUserId);
  const existing = await lockScopedDesignations(tx, input.scope);
  const roleIds = [...new Set([...existing.map((row) => row.roleDefinitionId), ...input.desired.map((row) => row.roleDefinitionId)])];
  const memberIds = [...new Set(input.desired.map((row) => row.memberId))];
  const [roles, ownedMembers] = await Promise.all([
    lockRoles(tx, input.scope.chapterId, roleIds),
    lockOwnedMembers(tx, input.scope.chapterId, memberIds),
  ]);
  if (!canManageProtectedRoles) {
    // Compare the locked desired snapshot before planning writes. In particular,
    // an omitted holder in a full replacement is a removal, and an existing ID
    // cannot be reused to move a protected holder to a different member or role.
    const protectedIds = new Set(roles.filter(role => isProtectedAssignmentRole(role.slug)).map(role => role.id));
    const retained = new Set<string>();
    for (const desired of input.desired) {
      const byId = desired.id ? existing.find(row => row.id === desired.id) : undefined;
      if (!protectedIds.has(desired.roleDefinitionId) && !(byId && protectedIds.has(byId.roleDefinitionId))) continue;
      const matches = desired.id
        ? existing.filter(row => row.id === desired.id && row.memberId === desired.memberId && row.roleDefinitionId === desired.roleDefinitionId)
        : existing.filter(row => row.memberId === desired.memberId && row.roleDefinitionId === desired.roleDefinitionId && normalizedTitle(row.title) === normalizedTitle(desired.title));
      if (matches.length !== 1 || retained.has(matches[0].id)) {
        throw new ChapterDesignationReconcileError("Only a Chapter Admin may change protected role holders.", 403);
      }
      retained.add(matches[0].id);
    }
    if (existing.some(row => protectedIds.has(row.roleDefinitionId) && !retained.has(row.id))) {
      throw new ChapterDesignationReconcileError("Only a Chapter Admin may change protected role holders.", 403);
    }
  }

  const plan = reconcileChapterDesignations({
    scope: input.scope,
    existing,
    desired: input.desired,
    ownedMemberIds: ownedMembers.map((member) => member.id),
    activeOwnedMemberIds: ownedMembers.filter((member) => member.status === "ACTIVE").map((member) => member.id),
    roles,
  });
  await applyChapterDesignationPlan(tx, plan, { actorUserId: input.actorUserId, requestId: input.requestId });
  return plan;
}
import { Prisma } from "@prisma/client";
