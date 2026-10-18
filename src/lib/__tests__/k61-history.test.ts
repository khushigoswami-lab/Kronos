import { describe, expect, it } from 'vitest';
import { hashStatsSnapshot, assertStatsRevision } from '../stats-change-history';
import { readStatsJson, updateCentralStatsSchema } from '../central-stats-resolver';

describe('K61 history boundaries and request validation', () => {
  it('hashes the exact canonical UTF-8 bytes without normalization', () => {
    expect(hashStatsSnapshot('{"a":"é"}')).not.toBe(hashStatsSnapshot('{"a":"é"}'));
    expect(hashStatsSnapshot('{"a":"1.0"}')).not.toBe(hashStatsSnapshot('{"a":"1"}'));
  });
  it('refuses oversize before/after evidence and revision exhaustion', () => {
    expect(() => hashStatsSnapshot('a'.repeat(262145))).toThrow('STATS_SNAPSHOT_TOO_LARGE');
    expect(() => assertStatsRevision(2147483647,2147483647)).toThrow('STATS_CONFIG_INVALID');
    expect(() => assertStatsRevision(0,1)).toThrow('STATS_VERSION_CONFLICT');
  });
  it('rejects unknown fields, empty PATCH and unsupported icons', () => {
    expect(updateCentralStatsSchema.safeParse({ expectedRevision: 0 }).success).toBe(false);
    expect(updateCentralStatsSchema.safeParse({ expectedRevision: 0, globalStats: [{ value: '1', label: 'Value', icon: '../file' }] }).success).toBe(false);
    expect(updateCentralStatsSchema.safeParse({ expectedRevision: 0, globalStats: [{ value: '1', label: 'Value' }], actorRef: 'forged' }).success).toBe(false);
  });
  it('returns BAD_JSON for malformed JSON and invalid UTF-8', async () => {
    await expect(readStatsJson(new Request('http://localhost', { method:'PATCH', body:'{' }))).rejects.toMatchObject({ code:'BAD_JSON', status:400 });
    await expect(readStatsJson(new Request('http://localhost', { method:'PATCH', body:new Uint8Array([0xff]) }))).rejects.toMatchObject({ code:'BAD_JSON' });
  });
  it('bounds bytes rather than JS string length', async () => {
    await expect(readStatsJson(new Request('http://localhost', { method:'PATCH', body:'é'.repeat(17000) }))).rejects.toMatchObject({ status:413 });
  });
});
