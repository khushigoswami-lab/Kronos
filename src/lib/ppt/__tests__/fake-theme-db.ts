/**
 * Minimal in-memory stand-in for the Prisma client, covering exactly the delegates the
 * theme / theme-preset routes touch. Shared by the route tests so they exercise the real
 * write path (activation flips, write-through, ownership checks) instead of call spies.
 * Not a test file itself (no `.test.` in the name).
 */

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    if (expected === undefined) return true;
    const actual = row[key];
    if (expected && typeof expected === "object" && !(expected instanceof Date) && "in" in (expected as Row)) {
      return ((expected as { in: unknown[] }).in).includes(actual);
    }
    if (expected instanceof Date) return actual instanceof Date && actual.getTime() === expected.getTime();
    return actual === expected;
  });
}

function uniqueViolation(): Error & { code: string } {
  return Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
}

export interface FakeThemeDb {
  client: Record<string, unknown>;
  presets: Row[];
  theme: Row | null;
  assets: Row[];
  masters: Row[];
  reset(): void;
  addAsset(id: string, chapterId: string, scope?: string): void;
  addMaster(id: string, chapterId: string, isArchived?: boolean): void;
  addPreset(preset: Partial<Row> & { chapterId: string; name: string }): Row;
}

export function createFakeThemeDb(): FakeThemeDb {
  let clock = Date.UTC(2026, 9, 5, 12, 0, 0);
  let counter = 0;
  const tick = () => new Date((clock += 1000));
  const nextId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

  const db: FakeThemeDb = {
    client: {},
    presets: [],
    theme: null,
    assets: [],
    masters: [],
    reset() {
      db.presets = [];
      db.theme = null;
      db.assets = [];
      db.masters = [];
    },
    addAsset(id, chapterId, scope = "PRIVATE_PPT") {
      db.assets.push({ id, chapterId, filename: `${id}.png`, sha256: `${id}-hash`, publishingScope: scope });
    },
    addMaster(id, chapterId, isArchived = false) {
      db.masters.push({ id, chapterId, isArchived });
    },
    addPreset(preset) {
      const now = tick();
      const row: Row = {
        id: nextId(),
        isActive: false,
        brand: {},
        createdAt: now,
        updatedAt: now,
        createdBy: null,
        updatedBy: null,
        ...preset,
      };
      db.presets.push(row);
      return row;
    },
  };

  const chapterThemePreset = {
    findMany: async ({ where, orderBy }: { where?: Row; orderBy?: Array<Record<string, "asc" | "desc">> }) => {
      const rows = db.presets.filter((row) => matches(row, where));
      if (orderBy) {
        rows.sort((a, b) => {
          for (const clause of orderBy) {
            const [key, dir] = Object.entries(clause)[0];
            const av = a[key] as string | boolean;
            const bv = b[key] as string | boolean;
            if (av === bv) continue;
            const result = av > bv ? 1 : -1;
            return dir === "asc" ? result : -result;
          }
          return 0;
        });
      }
      return rows.map((row) => ({ ...row }));
    },
    findFirst: async ({ where }: { where?: Row }) => {
      const row = db.presets.find((candidate) => matches(candidate, where));
      return row ? { ...row } : null;
    },
    findUnique: async ({ where }: { where: Row }) => {
      const row = db.presets.find((candidate) => matches(candidate, where));
      return row ? { ...row } : null;
    },
    create: async ({ data }: { data: Row }) => {
      if (db.presets.some((row) => row.chapterId === data.chapterId && row.name === data.name)) throw uniqueViolation();
      if (data.isActive && db.presets.some((row) => row.chapterId === data.chapterId && row.isActive)) throw uniqueViolation();
      const now = tick();
      const row: Row = { id: nextId(), isActive: false, createdAt: now, updatedAt: now, createdBy: null, updatedBy: null, ...data };
      db.presets.push(row);
      return { ...row };
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const row = db.presets.find((candidate) => matches(candidate, where));
      if (!row) throw Object.assign(new Error("Record to update not found"), { code: "P2025" });
      if (typeof data.name === "string" && db.presets.some((other) => other !== row && other.chapterId === row.chapterId && other.name === data.name)) {
        throw uniqueViolation();
      }
      if (data.isActive === true && db.presets.some((other) => other !== row && other.chapterId === row.chapterId && other.isActive)) {
        throw uniqueViolation();
      }
      Object.assign(row, data, { updatedAt: tick() });
      return { ...row };
    },
    updateMany: async ({ where, data }: { where?: Row; data: Row }) => {
      const rows = db.presets.filter((row) => matches(row, where));
      for (const row of rows) Object.assign(row, data, { updatedAt: tick() });
      return { count: rows.length };
    },
    delete: async ({ where }: { where: Row }) => {
      const index = db.presets.findIndex((candidate) => matches(candidate, where));
      if (index < 0) throw Object.assign(new Error("Record to delete does not exist"), { code: "P2025" });
      const [row] = db.presets.splice(index, 1);
      return { ...row };
    },
  };

  const chapterTheme = {
    findUnique: async ({ where }: { where: Row }) => (db.theme && matches(db.theme, where) ? { ...db.theme } : null),
    upsert: async ({ where, create, update }: { where: Row; create: Row; update: Row }) => {
      if (db.theme && matches(db.theme, where)) db.theme = { ...db.theme, ...update, updatedAt: tick() };
      else db.theme = { id: nextId(), ...create, updatedAt: tick() };
      return { ...db.theme };
    },
  };

  const layoutAsset = {
    findMany: async ({ where }: { where?: Row }) => db.assets.filter((row) => matches(row, where)).map((row) => ({ ...row })),
    updateMany: async ({ where, data }: { where?: Row; data: Row }) => {
      const rows = db.assets.filter((row) => matches(row, where));
      for (const row of rows) Object.assign(row, data);
      return { count: rows.length };
    },
  };

  const masterLayout = {
    findMany: async ({ where }: { where?: Row }) => db.masters.filter((row) => matches(row, where)).map((row) => ({ ...row })),
  };

  db.client = {
    chapterThemePreset,
    chapterTheme,
    layoutAsset,
    masterLayout,
    // Real transaction semantics where it matters: a throw rolls every write back.
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
      const snapshot = structuredClone({ presets: db.presets, theme: db.theme, assets: db.assets });
      try {
        return await callback(db.client);
      } catch (error) {
        db.presets = snapshot.presets;
        db.theme = snapshot.theme;
        db.assets = snapshot.assets;
        throw error;
      }
    },
  };
  return db;
}

/** Process-wide instance: `vi.mock("@/lib/prisma")` factories hand out `fakeThemeDb.client`. */
export const fakeThemeDb = createFakeThemeDb();
