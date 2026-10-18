export type DbTargetDecision = {
  allow: boolean;
  reason: string;
  host?: string;
  database?: string;
};
export function parseDbTargetFlags(argv: string[], environmentHost?: string): { argv: string[]; expectHost?: string; expectDbIdentity?: string; identityOnly: boolean };
export function guardDbTarget(connectionString: string, flags: { mode: string; expectHost?: string }): DbTargetDecision;

export type DbIdentity = { dbIdentity: string; database: string; availableFields: string[]; unavailableFields: string[]; productionTarget: boolean };
export function readDbIdentity(db: { $queryRawUnsafe<T = unknown>(query: string): Promise<T> }): Promise<DbIdentity>;
export function assertDbIdentity(actual: Pick<DbIdentity, 'dbIdentity' | 'database' | 'productionTarget'>, expected: string | undefined, mode: string): void;
export function dbIdentitySummary(actual: DbIdentity): Omit<DbIdentity, 'productionTarget'>;
