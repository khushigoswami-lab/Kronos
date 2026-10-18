export type DbTargetDecision = {
  allow: boolean;
  reason: string;
  host?: string;
  database?: string;
};
export function parseDbTargetFlags(argv: string[], environmentHost?: string): { argv: string[]; expectHost?: string };
export function guardDbTarget(connectionString: string, flags: { mode: string; expectHost?: string }): DbTargetDecision;
