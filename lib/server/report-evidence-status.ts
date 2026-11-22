import { z } from "zod";
import type { Database } from "./operator-auth.ts";
import type { EvidenceAvailability } from "../report-evidence-status.ts";
import { opaqueIdSchema } from "../operator-contract.ts";
import { ApiError } from "./http.ts";
import { rawEvidenceExpired } from "./retention-policy.ts";

const ids=(limit:number)=>z.array(opaqueIdSchema).max(limit);
const manifestSchema=z.object({schemaVersion:z.literal(1),selection:z.object({baselineObservationIds:ids(250),followupObservationIds:ids(250),improvementRevisionIds:ids(12),outcomeIds:ids(50),auditFindings:z.array(z.object({auditId:opaqueIdSchema,findingIds:z.array(z.string().min(1).max(100)).max(50)})).max(3)})});
type Row={id:string;current:number;response_purged_at:number|null};
async function readRows(db:Database,pilotId:string,ids:string[],sql:(placeholders:string)=>string){
  const chunks:string[][]=[];for(let i=0;i<ids.length;i+=40)chunks.push(ids.slice(i,i+40));
  const rows=chunks.length?(await db.batch<Row>(chunks.map(c=>db.prepare(sql(c.map(()=>"?").join(","))).bind(pilotId,...c)))).flatMap(r=>r.results):[];
  return new Map(rows.map(row=>[row.id,row]));
}

// Derived on private operator access only. Never modifies the frozen manifest or
// fetches raw model text/citation payloads. Availability is not a digest audit.
export async function reportEvidenceAvailability(db:Database,pilot:{id:string;inquiry_id:string;closed_at:number|null},manifest:unknown,now:number):Promise<EvidenceAvailability>{
  const parsed=manifestSchema.safeParse(manifest);
  if(!parsed.success)throw new ApiError(503,"REPORT_MANIFEST_UNAVAILABLE","The private evidence selection cannot be checked safely.");
  const s=parsed.data.selection,observationIds=[...new Set([...s.baselineObservationIds,...s.followupObservationIds])];
  const [observations,improvements,outcomes]=await Promise.all([
    readRows(db,pilot.id,observationIds,list=>`SELECT o.id,o.response_purged_at,NOT EXISTS (SELECT 1 FROM cm_observations n WHERE n.supersedes_id=o.id) AS current FROM cm_observations o WHERE o.pilot_id=? AND o.id IN (${list})`),
    readRows(db,pilot.id,s.improvementRevisionIds,list=>`SELECT r.id,(i.current_revision_id=r.id) AS current FROM cm_improvement_revisions r JOIN cm_improvements i ON i.id=r.improvement_id AND i.pilot_id=r.pilot_id WHERE r.pilot_id=? AND r.id IN (${list})`),
    readRows(db,pilot.id,s.outcomeIds,list=>`SELECT o.id,NOT EXISTS (SELECT 1 FROM cm_outcomes n WHERE n.supersedes_id=o.id) AS current FROM cm_outcomes o WHERE o.pilot_id=? AND o.id IN (${list})`),
  ]);
  const sources:EvidenceAvailability["sources"]=[];
  for(const [kind,selected,rows] of [["observation",observationIds,observations],["improvement",s.improvementRevisionIds,improvements],["outcome",s.outcomeIds,outcomes]] as const){
    for(const id of selected){const row=rows.get(id);sources.push({kind,id,status:row?"available":"missing",current:row?row.current===1:null,rawPayload:!row||kind!=="observation"?null:row.response_purged_at!==null?"purged":rawEvidenceExpired(pilot.closed_at,now)?"expired_pending_purge":"within_retention"});}
  }
  for(const selected of s.auditFindings){
    // The immutable manifest establishes the previously selected audit. A later
    // inquiry attachment change must not relabel retained historical evidence.
    const row=await db.prepare(`SELECT a.expires_at,a.findings_json,EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=a.id AND d.authorized_by IS NOT NULL AND d.state IN ('authorized','in_progress','completed','failed')) AS erasing FROM cm_public_audits a WHERE a.id=?`).bind(selected.auditId).first<{expires_at:number;findings_json:string;erasing:number}>();
    let findingIds:Set<string>|null=null;
    if(row&&!row.erasing&&row.expires_at>now){
      try{findingIds=new Set(z.array(z.object({id:z.string()})).parse(JSON.parse(row.findings_json)).map(f=>f.id));}catch{throw new ApiError(503,"REPORT_SOURCE_UNAVAILABLE","Audit source metadata cannot be checked safely.");}
    }
    for(const findingId of selected.findingIds)sources.push({kind:"audit_finding",id:selected.auditId,findingId,status:!row?"missing":row.erasing?"erasure_pending":row.expires_at<=now?"expired":findingIds!.has(findingId)?"available":"missing",current:null,rawPayload:null});
  }
  return {checkedAt:new Date(now).toISOString(),sources};
}
