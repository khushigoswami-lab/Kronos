// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Prisma, PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import { claimNextJob, completeJob, rescheduleJob, releaseStaleJobs, withClaimedJob, type ClaimedJob } from '../queue/poller';
import { prisma } from '../db/prisma';
import { handleJobResult, persistRtLockSlipsStamp, discardEarlierImportReceipts } from '../queue/processor';
import { applyRtLockToClaimedJob, completeJobWithPromotion, isEffectiveRtLockRow } from '../queue/rt-lock';

// Only external app/browser boundaries are mocked. All Prisma/SQL and queue
// helpers below are the shipped modules against the new owned native database.
vi.mock('../browser/manager', () => ({ BrowserManager: class {} }));
vi.mock('../browser/bni-login', () => ({ loginToBniConnect: vi.fn(), isSessionValid: vi.fn() }));
vi.mock('../browser/report-download', () => ({ downloadReport: vi.fn() }));

const enabled = process.env.S31_NATIVE_PG === '1';
const artifact = path.resolve('artifacts/pathway-S/S31-INTEGRATION-PG');
const receiptRoot = path.join(artifact, 'races-' + Date.now());
const receipts = { PALMS: { v: 1, payloadHash: 'synthetic-p', result: { success: true } }, SLIPS_AUDIT: { v: 1, payloadHash: 'synthetic-s', result: { success: true } } };
const baseData = { bniWorkerSubmissionReceipts: receipts, commands: { keep: true } };
const peer = new PrismaClient();
const observer = new PrismaClient();
const lease = config.lockTimeoutMs;
const tomorrow = new Date(Date.now() + 86400000);
const meeting = tomorrow.toISOString().slice(0, 10);
const meetingDay = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'][tomorrow.getUTCDay()] as any;
const success = () => ({success:true,results:new Map()});
const failure = () => ({success:false,results:new Map(),error:'synthetic rejected submit'});
const slips = () => new Map([['SLIPS_AUDIT',{success:true,reportType:'SLIPS_AUDIT',slipsMeetingDate:meeting,slipsOutcome:'IMPORTED' as const}]]);
const gate = () => { let resolve!:()=>void; const promise=new Promise<void>(r=>{resolve=r;}); return {promise,resolve}; };
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let tables:string[], before:Record<string,any[]>, sequence=0;

async function snapshot() {
  const entries=await Promise.all(tables.map(async name=>{
    // Identifiers come exclusively from the owned DB catalog, escaped as identifiers.
    const rows=await observer.$queryRawUnsafe<any[]>(`SELECT row_to_json(t) AS row FROM public."${name.replaceAll('"','""')}" t ORDER BY to_jsonb(t)::text`);
    return [name,rows.map(r=>r.row)] as const;
  }));
  return Object.fromEntries(entries);
}
function summary(value:Record<string,any[]>) { return Object.fromEntries(Object.entries(value).map(([name,rows])=>[name,{count:rows.length,sha256:digest(rows)}])); }
async function ownedIdentity(db:PrismaClient) {
  const [row]=await db.$queryRaw<any[]>`SELECT current_database() AS db,current_user AS usr,inet_server_port() AS port,host(inet_server_addr()) AS address,current_setting('data_directory') AS data,(SELECT system_identifier::text FROM pg_control_system()) AS system`;
  const expected=JSON.parse(fs.readFileSync(path.join(artifact,'native-ready.json'),'utf8'));
  expect(row).toMatchObject({db:'s31_claim_fence_20261015',usr:'s31_synthetic',port:55443,address:'127.0.0.1',system:expected.identity.system_identifier});
  expect(row.data.replaceAll('\\','/').toLowerCase()).toBe(expected.dataDirectory.replaceAll('\\','/').toLowerCase());
  return row;
}
async function fixture(overrides: Record<string,any> = {}) {
  const id='s31-pg-'+randomUUID();
  const chapter=await prisma.chapter.create({data:{id,name:'Synthetic S31',slug:id,timezone:'UTC',meetingDay,slipCutoffDayOffset:-1,slipCutoffTimeOfDay:'00:00'}});
  await prisma.bniCredential.create({data:{chapterId:id,encryptedUsername:'synthetic',encryptedPassword:'synthetic',iv:'synthetic',createdBy:'synthetic',validationStatus:'BASELINE',isValidated:true}});
  const job=await prisma.bniFetchJob.create({data:{id:id+'-job',chapterId:id,reportTypes:['PALMS','SLIPS_AUDIT','SPONSOR'],triggeredBy:'synthetic',triggerType:'MANUAL',status:'PENDING',scheduledFor:new Date(Date.now()-1000),resultData:baseData,...overrides}});
  return {job,chapter};
}
async function acquired(overrides:Record<string,any> = {}) {
  const {job}=await fixture(overrides);
  const claim=await claimNextJob();
  expect(claim?.id).toBe(job.id);
  return claim!;
}
const rowOf=(job:ClaimedJob)=>prisma.bniFetchJob.findUniqueOrThrow({where:{id:job.id}});
const lost=(operation:Promise<unknown>)=>expect(operation).rejects.toMatchObject({name:'LostClaimError'});
async function expired(job:ClaimedJob) {
  await peer.$executeRaw`UPDATE "BniFetchJob" SET "lockedAt"=clock_timestamp()-interval '1 day' WHERE id=${job.id}`;
}
async function waitBlocked(pid:number) {
  for(let i=0;i<200;i++) {
    const [state]=await observer.$queryRaw<any[]>`SELECT wait_event_type FROM pg_stat_activity WHERE pid=${pid}`;
    if(state?.wait_event_type==='Lock') {
      fs.appendFileSync(path.join(receiptRoot,'lock-waits.jsonl'),JSON.stringify({pid,waitEventType:state.wait_event_type,at:new Date().toISOString()})+'\n');
      return;
    }
    await new Promise(r=>setTimeout(r,5));
  }
  throw Error('Independent connection did not reach a real row-lock wait');
}

describe.skipIf(!enabled)('S31 actual owned native PostgreSQL claim fence',()=>{
  beforeAll(async()=>{
    const url=new URL(process.env.DATABASE_URL!);
    expect([url.hostname,url.port,url.pathname]).toEqual(['127.0.0.1','55443','/s31_claim_fence_20261015']);
    await Promise.all([ownedIdentity(prisma),ownedIdentity(peer),ownedIdentity(observer)]);
    tables=(await observer.$queryRaw<{tablename:string}[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`).map(r=>r.tablename);
    fs.mkdirSync(receiptRoot,{recursive:true});
    fs.writeFileSync(path.join(receiptRoot,'identity.json'),JSON.stringify(await ownedIdentity(prisma),null,2));
  });
  beforeEach(async()=>{ config.lockTimeoutMs=lease; await ownedIdentity(prisma); before=await snapshot(); });
  afterEach(async(context)=>{
    vi.restoreAllMocks(); config.lockTimeoutMs=lease;
    const after=await snapshot();
    // Every pre-existing row of EVERY baseline table must survive byte-for-byte.
    // New fixtures are append-only; no cleanup, reset, TRUNCATE or DELETE.
    for(const table of tables) {
      const rows=new Set(after[table].map(row=>JSON.stringify(row)));
      for(const row of before[table])expect(rows.has(JSON.stringify(row)),`${table} baseline row changed`).toBe(true);
    }
    fs.writeFileSync(path.join(receiptRoot,String(++sequence).padStart(3,'0')+'.json'),JSON.stringify({test:context.task.name,before:summary(before),after:summary(after),baselinePreserved:true},null,2));
    await ownedIdentity(prisma);
  });
  afterAll(async()=>{ await Promise.all([prisma.$disconnect(),peer.$disconnect(),observer.$disconnect()]); });

  test('timestamp(3) atomic UPDATE RETURNING captures exact immutable tuple and enum-array geometry',async()=>{
    const job=await acquired();
    const [geometry]=await prisma.$queryRaw<any[]>`SELECT data_type,datetime_precision FROM information_schema.columns WHERE table_schema='public' AND table_name='BniFetchJob' AND column_name='lockedAt'`;
    expect(geometry).toEqual({data_type:'timestamp without time zone',datetime_precision:3});
    const current=await rowOf(job);
    expect(job.claim).toEqual({id:current.id,lockedBy:current.lockedBy,lockedAtMs:+current.lockedAt!,attempts:current.attempts});
    expect(Object.isFrozen(job.claim)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(job,'claim')?.writable).toBe(false);
    await withClaimedJob(job,()=>({reportTypes:['SPONSOR']}));
    expect((await rowOf(job)).reportTypes).toEqual(['SPONSOR']);
    await completeJob(job,true,async persisted=>persisted as Prisma.InputJsonValue);
    expect((await rowOf(job)).resultData).toEqual(baseData);
  });
  test.each(['lockedBy','lockedAt','attempts','status'] as const)('exact tuple rejects independent %s mismatch without changing receipts',async(field)=>{
    const job=await acquired();
    await peer.bniFetchJob.update({where:{id:job.id},data:{[field]:field==='lockedBy'?'other-worker':field==='lockedAt'?new Date(job.claim.lockedAtMs+1):field==='attempts'?job.claim.attempts+1:'FAILED'}});
    const before=await rowOf(job);
    await lost(completeJob(job,true,async()=>({clobbered:true})));
    expect(await rowOf(job)).toEqual(before);
    // Terminalize only the current fixture so subsequent poller tests have no runnable older row.
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test('expired before transition, then release and same-worker reclaim rejects the original acquisition',async()=>{
    const job=await acquired(); await expired(job);
    await lost(rescheduleJob(job,0));
    // Prior failed-run fixtures remain untouched; only this day-old lease is releasable.
    config.lockTimeoutMs=24*60*60_000;
    expect(await releaseStaleJobs()).toBe(1);
    config.lockTimeoutMs=lease;
    const retry=await claimNextJob();expect(retry?.id).toBe(job.id);expect(retry?.claim.lockedBy).toBe(job.claim.lockedBy);expect(retry?.claim.attempts).toBe(job.claim.attempts+1);
    await lost(completeJob(job,false,async()=>({clobbered:true})));
    expect((await rowOf(job)).resultData).toEqual(baseData);
    await completeJob(retry!,true);
  });
  test('expiry without reclaim uses database clock and preserves the full current row',async()=>{
    const job=await acquired();config.lockTimeoutMs=1;await peer.$executeRaw`SELECT pg_sleep(0.01)`;
    const before=await rowOf(job);await lost(completeJob(job,true));expect(await rowOf(job)).toEqual(before);
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test('delayed hydration cannot borrow a replacement attempt even for the same worker',async()=>{
    const {job}=await fixture();
    const original=prisma.bniFetchJob.findUnique.bind(prisma.bniFetchJob);
    vi.spyOn(prisma.bniFetchJob as {findUnique:(args:any)=>Promise<any>},'findUnique').mockImplementationOnce(async(args:any)=>{
      await peer.bniFetchJob.update({where:{id:job.id},data:{attempts:{increment:1},lockedAt:new Date(Date.now()+1)}});
      return original(args);
    });
    expect(await claimNextJob()).toBeNull();
    expect((await rowOf(job as ClaimedJob)).attempts).toBe(2);
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test('delayed hydration rejects an unchanged tuple that expired during hydration',async()=>{
    const {job}=await fixture(); const original=prisma.bniFetchJob.findUnique.bind(prisma.bniFetchJob);
    vi.spyOn(prisma.bniFetchJob as {findUnique:(args:any)=>Promise<any>},'findUnique').mockImplementationOnce(async(args:any)=>{config.lockTimeoutMs=1;await peer.$executeRaw`SELECT pg_sleep(0.01)`;return original(args);});
    expect(await claimNextJob()).toBeNull();
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test.each(['receipt-first','worker-first'] as const)('independent concurrent connections %s preserve receipt writer and completion merge',async(order)=>{
    const job=await acquired(), entered=gate(), release=gate();
    let writerPid=0,workerPid=0;
    const merge=async(persisted:any)=>({...persisted,workerOutcome:{success:true}});
    if(order==='receipt-first') {
      const writer=peer.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM "BniFetchJob" WHERE id=${job.id} FOR UPDATE`;
        await tx.$executeRaw`UPDATE "BniFetchJob" SET "resultData"="resultData" || '{"concurrentReceipt":{"success":true}}'::jsonb WHERE id=${job.id}`;
        entered.resolve();await release.promise;
      });
      await entered.promise;
      const worker=prisma.$transaction(async tx=>{[{pid:workerPid}]=await tx.$queryRaw<any[]>`SELECT pg_backend_pid() AS pid`; await completeJob(job,true,merge,undefined,tx);});
      try {await waitBlocked(workerPid||await (async()=>{for(let i=0;i<200&&!workerPid;i++)await new Promise(r=>setTimeout(r,5));return workerPid;})());}finally{release.resolve();}
      await Promise.all([worker,writer]);
    } else {
      const worker=completeJob(job,true,async persisted=>{entered.resolve();await release.promise;return merge(persisted);});
      await entered.promise;
      const writer=peer.$transaction(async tx=>{[{pid:writerPid}]=await tx.$queryRaw<any[]>`SELECT pg_backend_pid() AS pid`;await tx.$executeRaw`UPDATE "BniFetchJob" SET "resultData"="resultData" || '{"concurrentReceipt":{"success":true}}'::jsonb WHERE id=${job.id}`;});
      try {for(let i=0;i<200&&!writerPid;i++)await new Promise(r=>setTimeout(r,5));await waitBlocked(writerPid);}finally{release.resolve();}
      await Promise.all([worker,writer]);
    }
    expect((await rowOf(job)).resultData).toEqual({...baseData,workerOutcome:{success:true},concurrentReceipt:{success:true}});
  });
  test.each(['fresh-after-wait','expired-after-wait','reclaimed-after-wait'] as const)('row-lock wait checks tuple and database freshness %s',async(mode)=>{
    const job=await acquired(),entered=gate(),release=gate();let workerPid=0;let called=false;
    const holder=peer.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM "BniFetchJob" WHERE id=${job.id} FOR UPDATE`;entered.resolve();await release.promise;
      if(mode==='reclaimed-after-wait')await tx.bniFetchJob.update({where:{id:job.id},data:{attempts:{increment:1},lockedAt:new Date()}});
    });await entered.promise;
    const worker=prisma.$transaction(async tx=>{[{pid:workerPid}]=await tx.$queryRaw<any[]>`SELECT pg_backend_pid() AS pid`;await completeJob(job,true,async persisted=>{called=true;return persisted as Prisma.InputJsonValue;},undefined,tx);});
    // Attach rejection handler before intentionally blocking/expiring the worker.
    const checked=mode==='fresh-after-wait'?worker:lost(worker);
    try {
      for(let i=0;i<200&&!workerPid;i++)await new Promise(r=>setTimeout(r,5));await waitBlocked(workerPid);
      if(mode==='expired-after-wait'){config.lockTimeoutMs=1;await observer.$executeRaw`SELECT pg_sleep(0.01)`;}
    }finally{release.resolve();}
    await Promise.all([holder,checked]);expect(called).toBe(mode==='fresh-after-wait');
    expect((await rowOf(job)).resultData).toEqual(baseData);
    if(mode!=='fresh-after-wait')await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test.each(['completion','reschedule','promotion'] as const)('last-CAS expiry rolls back %s credential and R&T side effects',async(mode)=>{
    const job=await acquired({triggerType:'VALIDATION'});job.rtLockTarget=meeting;
    const row=await rowOf(job),credential=await prisma.bniCredential.findUniqueOrThrow({where:{chapterId:job.chapterId}});
    let callbackRan=false;
    const sideEffect=async(tx:Prisma.TransactionClient)=>{
      callbackRan=true;
      await tx.bniCredential.update({where:{chapterId:job.chapterId},data:{validationStatus:'SHOULD_ROLL_BACK'}});
      await tx.bniFetchJob.update({where:{id:job.id},data:{resultData:{...baseData,rtLock:{meetingDate:meeting,role:'PROMOTED'}}}});
      config.lockTimeoutMs=1;await tx.$executeRaw`SELECT pg_sleep(0.01)`;
    };
    if(mode==='completion')await lost(completeJob(job,true,async(persisted,tx)=>{await sideEffect(tx);return persisted as Prisma.InputJsonValue;}));
    else if(mode==='reschedule')await lost(rescheduleJob(job,0,'retry',sideEffect));
    else await lost(completeJobWithPromotion(job,async(persisted,tx)=>{await sideEffect(tx);return persisted as Prisma.InputJsonValue;},slips()));
    expect(callbackRan).toBe(true);
    expect(await rowOf(job)).toEqual(row);
    expect(await prisma.bniCredential.findUnique({where:{chapterId:job.chapterId}})).toEqual(credential);
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test.each(['success','retry','terminal'] as const)('real handleJobResult %s final-CAS expiry rolls back its own credential callback',async(mode)=>{
    const job=await acquired({triggerType:'VALIDATION',attempts:mode==='terminal'?2:0});
    const row=await rowOf(job),credential=await peer.bniCredential.findUniqueOrThrow({where:{chapterId:job.chapterId}});
    let credentialCallbackRan=false;
    const original=prisma.$transaction.bind(prisma);
    // Decorate the transaction boundary only to expire the lease AFTER the real
    // credential UPDATE. Every method still executes against the native engine.
    vi.spyOn(prisma as any,'$transaction').mockImplementation(async (build:any)=>original(async tx=>{
      const decorated=new Proxy(tx,{get(target,key){
        if(key==='bniCredential')return new Proxy(target.bniCredential,{get(delegate,method){
          if(method==='update')return async(args:any)=>{
            const result=await delegate.update(args);credentialCallbackRan=true;
            config.lockTimeoutMs=1;await tx.$executeRaw`SELECT pg_sleep(0.01)`;return result;
          };
          return Reflect.get(delegate,method);
        }});
        return Reflect.get(target,key);
      }});
      await build(decorated);
    }));
    await lost(handleJobResult(job,mode==='success'?success():failure()));
    expect(credentialCallbackRan).toBe(true);
    expect(await rowOf(job)).toEqual(row);
    expect(await peer.bniCredential.findUnique({where:{chapterId:job.chapterId}})).toEqual(credential);
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test.each(['success','retry','terminal'] as const)('real handleJobResult %s credential transition and receipt preservation',async(mode)=>{
    const job=await acquired({triggerType:'VALIDATION',attempts:mode==='terminal'?2:0});
    await handleJobResult(job,mode==='success'?success():failure());
    const row=await rowOf(job),credential=await prisma.bniCredential.findUniqueOrThrow({where:{chapterId:job.chapterId}});
    expect(row.status).toBe(mode==='success'?'COMPLETED':mode==='retry'?'PENDING':'FAILED');
    expect(credential.validationStatus).toBe(mode==='success'?'COMPLETED':mode==='retry'?'RETRYING_2':'FAILED');
    expect(row.resultData).toEqual(baseData);
    if(mode!=='success')await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
  test('real promotion advisory lock, receipts and Slips stamp create an effective lock',async()=>{
    const job=await acquired();job.rtLockTarget=meeting;
    await completeJobWithPromotion(job,async data=>data as Prisma.InputJsonValue,slips());
    const row=await rowOf(job);expect(row.status).toBe('COMPLETED');expect(isEffectiveRtLockRow(row.resultData,meeting)).toBe(true);
    expect((row.resultData as any).rtLock).toMatchObject({role:'PROMOTED',attemptClaimedAt:new Date(job.claim.lockedAtMs).toISOString()});
    expect((row.resultData as any).bniWorkerSubmissionReceipts).toEqual(receipts);
  });
  test('real R&T claim filter atomically empties types while retaining route receipts',async()=>{
    const job=await acquired({reportTypes:['PALMS','SLIPS_AUDIT']});
    await peer.bniFetchJob.create({data:{chapterId:job.chapterId,reportTypes:['PALMS','SLIPS_AUDIT'],status:'COMPLETED',completedAt:new Date(),triggeredBy:'synthetic',triggerType:'RT_LOCK',resultData:{...baseData,rtLock:{meetingDate:meeting,slipsMeetingDate:meeting,slipsOutcome:'IMPORTED'}}}});
    expect(await applyRtLockToClaimedJob(job)).toBe('DONE');
    const row=await rowOf(job);expect(row.status).toBe('COMPLETED');expect(row.reportTypes).toEqual([]);expect((row.resultData as any).bniWorkerSubmissionReceipts).toEqual(receipts);
  });
  test('real stamp and receipt discard preserve unrelated metadata and fail stale acquisition',async()=>{
    const job=await acquired({triggerType:'RT_LOCK',resultData:{...baseData,rtLock:{meetingDate:meeting,role:'LOCK'}}});
    await persistRtLockSlipsStamp(job,{slipsMeetingDate:meeting,slipsOutcome:'IMPORTED'});
    await discardEarlierImportReceipts(job,['PALMS']);
    const row=await rowOf(job);expect((row.resultData as any).rtLock.slipsMeetingDate).toBe(meeting);expect((row.resultData as any).bniWorkerSubmissionReceipts).toEqual({SLIPS_AUDIT:receipts.SLIPS_AUDIT});expect((row.resultData as any).commands).toEqual(baseData.commands);
    await expired(job);const before=await rowOf(job);await lost(discardEarlierImportReceipts(job,['SLIPS_AUDIT']));expect(await rowOf(job)).toEqual(before);
    await peer.bniFetchJob.update({where:{id:job.id},data:{status:'COMPLETED'}});
  });
});
