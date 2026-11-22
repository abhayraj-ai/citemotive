import { ApiError,sha256 } from "./http.ts";
import { replayErasureLedgerPage,readRecoveryLedgerPage,invalidateRestoredAuthority,reconcileRestoredInquiryChildren,stepErasure,type ErasureContext } from "./erasure.ts";
import { planMaintenance,applyMaintenance,type MaintenanceKind } from "./maintenance.ts";

// Isolated recovery runner, not a production restore or traffic-release adapter.
// Progress lives in the databases. This in-memory cursor is only a convenience:
// after interruption create a new run; ledger replay safely reopens obligations.
const cleanup:MaintenanceKind[]=["raw_evidence","sessions","idempotency","rate_buckets","audits","unlinked_activity","consent"];
type Phase="import_ledger"|"invalidate_authority"|"restore_children"|"erase"|"cleanup"|"verify_ledger"|"verify_local";
const identity=(o:{id:string;scope_type:string;scope_id:string;reason_code:string;requested_at:number;authorized_by:string})=>JSON.stringify([o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by]);
export function createRecoveryRun(c:ErasureContext,limit=25){
  let phase:Phase="import_ledger",cursor:string|null=null,importDigest="",verifyDigest="",cleanupIndex=0,busy=false;
  function ready(){if(c.environment!=="isolated-synthetic"||c.trafficDisabled!==true||c.db===c.ledger||!/^[a-f0-9]{32}$/.test(c.authority)||!Number.isSafeInteger(c.now())||c.now()<0)throw new ApiError(503,"RECOVERY_NOT_READY","Only an isolated, non-serving restore with separate ledger and explicit actor can be processed.");if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 records per recovery step.");}
  function restart(){phase="import_ledger";cursor=null;importDigest="";verifyDigest="";cleanupIndex=0;}
  ready();
  return {async step(){
    ready();if(busy)throw new ApiError(409,"RECOVERY_IN_PROGRESS","Wait for this recovery step before starting another.");busy=true;
    try{
      if(phase==="import_ledger"){
        const page=await replayErasureLedgerPage(c,cursor,limit);importDigest=await sha256(importDigest+page.identityDigest);cursor=page.nextCursor;
        if(!cursor)phase="invalidate_authority";return {state:"in_progress",phase:"import_ledger",processed:page.obligationIds.length,trafficReleaseAllowed:false as const};
      }
      // A known ledger outage blocks the next work step. This read is not an
      // atomic lock across both stores; physical isolation remains external.
      await readRecoveryLedgerPage(c,null,1);
      if(phase==="invalidate_authority"){
        const result=await invalidateRestoredAuthority(c,limit);if(result.state==="authority_invalidated")phase="restore_children";
        return {state:"in_progress",phase:"invalidate_authority",processed:result.processed,trafficReleaseAllowed:false as const};
      }
      if(phase==="restore_children"){
        const parent=await c.db.prepare(`SELECT d.id FROM cm_deletion_records d WHERE d.scope_type='inquiry' AND d.authorized_by IS NOT NULL AND d.state IN ('authorized','in_progress','completed','failed')
          AND EXISTS (SELECT 1 FROM cm_pilots p WHERE p.inquiry_id=d.scope_id AND NOT EXISTS (SELECT 1 FROM cm_deletion_records child WHERE child.scope_type='pilot' AND child.scope_id=p.id AND child.authorized_by IS NOT NULL AND child.state IN ('authorized','in_progress','failed'))) ORDER BY d.id LIMIT 1`).first<{id:string}>();
        if(parent){const result=await reconcileRestoredInquiryChildren(c,parent.id,limit);restart();return {state:"in_progress",phase:"restore_children",processed:result.processed,trafficReleaseAllowed:false as const};}
        phase="erase";return {state:"in_progress",phase,processed:0,trafficReleaseAllowed:false as const};
      }
      if(phase==="erase"){
        const obligation=await c.db.prepare("SELECT id FROM cm_deletion_records WHERE authorized_by IS NOT NULL AND state IN ('authorized','in_progress','failed') ORDER BY CASE scope_type WHEN 'pilot' THEN 0 WHEN 'inquiry' THEN 1 ELSE 2 END,id LIMIT 1").first<{id:string}>();
        if(obligation){const result=await stepErasure(c,obligation.id,limit);if(result.state==="awaiting_pilot_erasure"){phase="restore_children";}return {state:"in_progress",phase:"erase",processed:result.deleted,trafficReleaseAllowed:false as const};}
        phase="cleanup";return {state:"in_progress",phase,processed:0,trafficReleaseAllowed:false as const};
      }
      if(phase==="cleanup"){
        const kind=cleanup[cleanupIndex];const plan=await planMaintenance(c,kind,limit);
        if(plan.items.length){const result=await applyMaintenance(c,plan);return {state:"in_progress",phase:"cleanup",kind,processed:result.completed,trafficReleaseAllowed:false as const};}
        if(++cleanupIndex===cleanup.length){phase="verify_ledger";cursor=null;verifyDigest="";}return {state:"in_progress",phase:"cleanup",kind,processed:0,trafficReleaseAllowed:false as const};
      }
      if(phase==="verify_ledger"){
        const page=await readRecoveryLedgerPage(c,cursor,limit);
        for(const o of page.obligations){
          const local=await c.db.prepare("SELECT id,scope_type,scope_id,reason_code,requested_at,authorized_by,state FROM cm_deletion_records WHERE id=?").bind(o.id).first<typeof o>();
          if(!local||identity(local)!==identity(o)||local.state!=="completed"){restart();throw new ApiError(409,"RECOVERY_LEDGER_CHANGED","Replay all independent obligations again before completing recovery checks.");}
        }
        verifyDigest=await sha256(verifyDigest+page.identityDigest);cursor=page.nextCursor;
        if(!cursor){if(verifyDigest!==importDigest){restart();throw new ApiError(409,"RECOVERY_LEDGER_CHANGED","Independent obligations changed during recovery; a fresh full pass is required.");}phase="verify_local";}
        return {state:"in_progress",phase:"verify_ledger",processed:page.obligations.length,trafficReleaseAllowed:false as const};
      }
      // These are observations at a point in time, never a durable release token.
      const violations=(await c.db.prepare("PRAGMA foreign_key_check").all()).results;
      if(violations.length)throw new ApiError(503,"RECOVERY_INTEGRITY_FAILED","Foreign-key checks failed; keep the restored database isolated.");
      const unsafe=await c.db.prepare(`SELECT
        EXISTS(SELECT 1 FROM cm_report_sessions) AS sessions,
        EXISTS(SELECT 1 FROM cm_report_shares WHERE revoked_at IS NULL) AS shares,
        EXISTS(SELECT 1 FROM cm_operators WHERE active=1) AS operators,
        EXISTS(SELECT 1 FROM cm_idempotency_records WHERE state='reserved') AS leases,
        EXISTS(SELECT 1 FROM cm_deletion_records d WHERE d.authorized_by IS NOT NULL AND d.state!='requested' AND (d.state!='completed' OR d.scope_type NOT IN ('pilot','inquiry') OR
          (d.scope_type='pilot' AND EXISTS(SELECT 1 FROM cm_pilots p WHERE p.id=d.scope_id)) OR
          (d.scope_type='inquiry' AND (EXISTS(SELECT 1 FROM cm_inquiries i WHERE i.id=d.scope_id) OR EXISTS(SELECT 1 FROM cm_pilots p WHERE p.inquiry_id=d.scope_id))))) AS erasure`).first<Record<string,number>>();
      if(!unsafe||Object.values(unsafe).some(Boolean)){restart();throw new ApiError(409,"RECOVERY_NOT_RECONCILED","Restored authority or erased source data remains; repeat recovery preparation.");}
      const review:MaintenanceKind[]=[];
      for(const kind of ["pilot_core","inquiry_core",...cleanup] as MaintenanceKind[]){if((await planMaintenance(c,kind,1)).items.length)review.push(kind);}
      const checkedAt=new Date(c.now()).toISOString();
      // Recheck every future call; no permanently cached success after mutation.
      phase="verify_ledger";cursor=null;verifyDigest="";
      return {state:review.length?"review_required":"local_checks_passed",phase:"verify_local",checkedAt,review,ledgerIdentityDigest:importDigest,trafficReleaseAllowed:false as const,remainingGates:["verified provider restore/ledger boundary","current operator authorization reconciliation","ingress/readiness and application acceptance","explicit traffic-release approval"]};
    }finally{busy=false;}
  }};
}
