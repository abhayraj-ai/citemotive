import { ApiError,digest,opaqueId } from "./http.ts";
import { guard,requireOperator,type Operator,type OperatorContext } from "./operator-auth.ts";
import { reserveOperation } from "./inquiries.ts";
import { readPilot } from "./pilots.ts";
import { pilotErasureClear,pilotDeadlineSql } from "./retention-policy.ts";

export type EvidenceReceipt={data:{id:string;pilotId:string;version?:number;revisionId?:string;state?:string};requestId:string};
export const activeAuthor="EXISTS (SELECT 1 FROM cm_operators WHERE id=? AND active=1 AND version=?)";
export async function evidenceCommit(context:OperatorContext,statements:D1PreparedStatement[]){
  try{await context.db.batch(statements);}catch(error){
    if(error instanceof Error&&error.message.includes("cm_mutation_guard")){
      await requireOperator(context);
      throw new ApiError(409,"EVIDENCE_CHANGED","The pilot or evidence changed. Refresh and review before retrying.");
    }
    throw error;
  }
}
export function requireEvidenceState(status:string,correction:boolean){
  if(status==="draft")throw new ApiError(409,"PILOT_NOT_ACTIVE","Activate the agreed pilot before recording delivery evidence.");
  if(status!=="active"&&!correction)throw new ApiError(409,"PILOT_CLOSED","Closed pilots accept corrections to existing evidence only.");
}

export async function createEvidence(context:OperatorContext,operator:Operator,pilotId:string,kind:"observation"|"outcome"|"improvement"|"report",input:unknown,key:string,requestId:string,correction:boolean,
  prepare:(id:string,now:number)=>Promise<{statements:D1PreparedStatement[];extra?:Partial<EvidenceReceipt["data"]>;requiresRawRetention?:boolean}>){
  const now=context.now?.()??Date.now();const scope=`POST:/api/v1/operator/pilots/${pilotId}/${kind}:${operator.id}`;
  await readPilot(context,pilotId);
  // Same-scope replay remains readable after closure, but never after revocation.
  const reservation=await reserveOperation<EvidenceReceipt>(context.db,await digest(context.secret,JSON.stringify([scope,"key",key])),await digest(context.secret,JSON.stringify([scope,"body",input])),now,scope);
  if("replay" in reservation)return {body:reservation.replay,status:reservation.status};
  const lease=reservation.lease,id=opaqueId();
  try{
    const pilot=await readPilot(context,pilotId);requireEvidenceState(pilot.status,correction);
    const prepared=await prepare(id,now);
    // Preparation may outlive the reservation. Fence with commit-time, not the
    // earlier timestamp used on the immutable evidence records.
    const commitTime=context.now?.()??Date.now();
    const body:EvidenceReceipt={data:{id,pilotId,...prepared.extra},requestId};
    await evidenceCommit(context,[
      context.db.prepare(`UPDATE cm_pilots AS p SET version=version+1,updated_at=? WHERE id=? AND version=? AND status=? AND ${activeAuthor} AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?
        AND (?=0 OR p.closed_at IS NULL OR p.closed_at+7776000000>?)
        AND EXISTS (SELECT 1 FROM cm_idempotency_records WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?)`)
        .bind(commitTime,pilotId,pilot.version,pilot.status,operator.id,operator.version,commitTime,prepared.requiresRawRetention?1:0,commitTime,lease.id,lease.generation,commitTime,commitTime),
      guard(context,operator,requestId,kind,id,pilotId,commitTime),
      ...prepared.statements,
      context.db.prepare(`UPDATE cm_idempotency_records SET state='completed',resource_type=?,resource_id=?,response_status=201,response_json=?
        WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?`)
        .bind(kind,id,JSON.stringify(body),lease.id,lease.generation,commitTime,commitTime),
      guard(context,operator,requestId,kind,id,pilotId,commitTime),
    ]);
    return {body,status:201};
  }catch(error){
    try{await context.db.prepare("UPDATE cm_idempotency_records SET state='retryable' WHERE id=? AND lease_generation=? AND state='reserved'").bind(lease.id,lease.generation).run();}catch{/* Keep fencing on retry. */}
    throw error;
  }
}
