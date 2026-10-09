export type MemberFields = { role?: boolean; category?: boolean; company?: boolean };
export function isMemberFields(value: unknown): value is MemberFields;
