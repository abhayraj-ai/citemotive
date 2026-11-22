import { ApiError,sha256 } from "./http.ts";
import { guard,type Operator,type OperatorContext } from "./operator-auth.ts";
import { createEvidence } from "./evidence-write.ts";
import { requireRetainedPilot,reportErasureClear,pilotErasureClear,pilotRetentionEnd,reportUnavailable } from "./report-access.ts";
import { reportSources } from "./report-sources.ts";
import { buildReportProjection,type CustomerReport } from "../report-projection.ts";
import type { ReportInput } from "../report-contract.ts";
import { reportEvidenceAvailability } from "./report-evidence-status.ts";

export async function createReport(context:OperatorContext,operator:Operator,pilotId:string,input:ReportInput,key:string,requestId:string){
  return createEvidence(context,operator,pilotId,"report",input,key,requestId,!!input.correctsReportId,async(id,now)=>{
    const pilot=await requireRetainedPilot(context.db,pilotId,now);
    if(Date.parse(input.periodEnd)>now)throw new ApiError(422,"FUTURE_EVIDENCE","The report period cannot end in the future.");
    if(input.correctsReportId&&!await context.db.prepare(`SELECT r.id FROM cm_report_snapshots r JOIN cm_pilots p ON p.id=r.pilot_id WHERE r.id=? AND r.pilot_id=? AND ${reportErasureClear}
      AND NOT EXISTS (SELECT 1 FROM cm_report_snapshots n WHERE n.corrects_report_id=r.id)`).bind(input.correctsReportId,pilotId).first())throw new ApiError(409,"INVALID_CORRECTION","Correct the current report in this pilot.");
    const sources=await reportSources(context.db,pilot,input,now);
    const projection=buildReportProjection(input,{name:pilot.customer_name,websiteUrl:pilot.website_origin},sources);
    const publicJson=JSON.stringify(projection),digest=await sha256(publicJson);
    const manifest=JSON.stringify({schemaVersion:1,calculationVersion:projection.calculationVersion,pilotVersion:pilot.version,selection:{baselineObservationIds:input.baselineObservationIds,followupObservationIds:input.followupObservationIds,improvementRevisionIds:input.improvementRevisionIds,outcomeIds:input.outcomes.map(o=>o.id),auditFindings:input.auditFindings},period:projection.period,sourceDigests:await Promise.all(Object.entries(sources).flatMap(([kind,rows])=>rows.map(async row=>({kind,id:row.id,digest:await sha256(JSON.stringify(row))})))),sourceAvailability:"Check current source existence on access; this frozen manifest does not extend source retention."});
    if(new TextEncoder().encode(publicJson).byteLength+new TextEncoder().encode(manifest).byteLength>1048576)throw new ApiError(422,"REPORT_TOO_LARGE","Narrow the selected evidence; the combined frozen report and manifest exceed 1 MiB.");
    const statements=[
      context.db.prepare(`UPDATE cm_pilots AS p SET updated_at=updated_at WHERE id=? AND ${pilotErasureClear}`).bind(pilotId),guard(context,operator,requestId,"report",id,pilotId,now),
      ...(input.correctsReportId?[context.db.prepare(`UPDATE cm_report_snapshots AS r SET snapshot_version=snapshot_version WHERE r.id=? AND r.pilot_id=?
        AND EXISTS (SELECT 1 FROM cm_pilots p WHERE p.id=r.pilot_id AND ${reportErasureClear})
        AND NOT EXISTS (SELECT 1 FROM cm_report_snapshots n WHERE n.corrects_report_id=r.id)`).bind(input.correctsReportId,pilotId),guard(context,operator,requestId,"report",id,pilotId,now)]:[]),
      ...input.auditFindings.flatMap(a=>[context.db.prepare(`UPDATE cm_public_audits SET checked_at=checked_at WHERE id=? AND expires_at>? AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=cm_public_audits.id AND d.authorized_by IS NOT NULL AND d.state!='requested')`).bind(a.auditId,context.now?.()??Date.now()),guard(context,operator,requestId,"report",id,pilotId,now)]),
      context.db.prepare(`INSERT INTO cm_report_snapshots (id,pilot_id,kind,period_start,period_end,snapshot_version,projection_schema_version,public_projection_json,private_evidence_manifest_json,content_digest,corrects_report_id,created_at,created_by_operator_id)
        VALUES (?,?,?,?,?,1,1,?,?,?,?,?,?)`).bind(id,pilotId,input.kind,Date.parse(input.periodStart),Date.parse(input.periodEnd),publicJson,manifest,digest,input.correctsReportId??null,now,operator.id),guard(context,operator,requestId,"report",id,pilotId,now),
    ];
    return {extra:{version:1},statements};
  });
}

export async function readReport(context:OperatorContext,pilotId:string,reportId:string){
  const now=context.now?.()??Date.now(),pilot=await requireRetainedPilot(context.db,pilotId,now);
  const row=await context.db.prepare(`SELECT r.*,p.closed_at,n.id AS corrected_by FROM cm_report_snapshots r JOIN cm_pilots p ON p.id=r.pilot_id
    LEFT JOIN cm_report_snapshots n ON n.corrects_report_id=r.id WHERE r.id=? AND r.pilot_id=? AND ${reportErasureClear}`)
    .bind(reportId,pilotId).first<{id:string;pilot_id:string;kind:string;snapshot_version:number;content_digest:string;public_projection_json:string;private_evidence_manifest_json:string;corrects_report_id:string|null;corrected_by:string|null;created_at:number;closed_at:number|null}>();
  if(!row)throw reportUnavailable();const deadline=pilotRetentionEnd(row.closed_at);
  if(deadline!==null&&deadline<=(context.now?.()??Date.now()))throw reportUnavailable();
  const privateEvidenceManifest:unknown=JSON.parse(row.private_evidence_manifest_json);
  const sourceAvailability=await reportEvidenceAvailability(context.db,{...pilot,inquiry_id:pilot.inquiry_id},privateEvidenceManifest,now);
  return {id:row.id,pilotId:row.pilot_id,snapshotVersion:row.snapshot_version,contentDigest:row.content_digest,correctsReportId:row.corrects_report_id,correctedBy:row.corrected_by,createdAt:new Date(row.created_at).toISOString(),snapshot:JSON.parse(row.public_projection_json) as CustomerReport,privateEvidenceManifest,sourceAvailability};
}
