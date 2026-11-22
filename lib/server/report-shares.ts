import { ApiError,opaqueId,sha256 } from "./http.ts";
import { guard,type Operator,type OperatorContext } from "./operator-auth.ts";
import { activeAuthor,evidenceCommit } from "./evidence-write.ts";
import { readReport } from "./reports.ts";
import { reportErasureClear,requireRetainedPilot,pilotRetentionEnd,reportUnavailable } from "./report-access.ts";
import type { ShareInput } from "../report-contract.ts";

export async function issueReportShare(context:OperatorContext,operator:Operator,pilotId:string,reportId:string,input:ShareInput,requestId:string){
  if(!context.reportSharingReady)throw new ApiError(503,"REPORT_ACCESS_NOT_READY","Link issuance is disabled until confidential customer access is operationally verified.");
  const report=await readReport(context,pilotId,reportId);
  if(report.snapshotVersion!==input.snapshotVersion||report.contentDigest!==input.contentDigest)
    throw new ApiError(409,"REPORT_REVIEW_CHANGED","Review this exact saved report before issuing a link.");
  const pilot=await requireRetainedPilot(context.db,pilotId,context.now?.()??Date.now());
  const id=opaqueId(),token=opaqueId(32),hash=await sha256(token),now=context.now?.()??Date.now(),expiresAt=now+604800000;
  const retentionEnd=pilotRetentionEnd(pilot.closed_at);if(retentionEnd!==null&&retentionEnd<=now)throw reportUnavailable();
  try{await evidenceCommit(context,[
    context.db.prepare(`UPDATE cm_pilots SET version=version+1,updated_at=? WHERE id=? AND version=? AND ${activeAuthor}`)
      .bind(now,pilotId,pilot.version,operator.id,operator.version),
    guard(context,operator,requestId,"report_share",id,pilotId,now),
    context.db.prepare(`INSERT INTO cm_report_shares (id,pilot_id,report_id,token_hash,created_at,expires_at,reviewed_by_operator_id,reviewed_content_digest)
      SELECT ?,r.pilot_id,r.id,?,?,?,?,r.content_digest FROM cm_report_snapshots r JOIN cm_pilots p ON p.id=r.pilot_id
      WHERE r.id=? AND r.pilot_id=? AND r.snapshot_version=? AND r.content_digest=? AND ${reportErasureClear}`)
      .bind(id,hash,now,expiresAt,operator.id,reportId,pilotId,input.snapshotVersion,input.contentDigest),
    guard(context,operator,requestId,"report_share",id,pilotId,now),
    context.db.prepare(`INSERT INTO cm_activity_events (id,operator_id,action,resource_type,resource_id,pilot_id,occurred_at,request_id,metadata_json)
      VALUES (?,?,'report_share_issued','report_share',?,?,?,?,'{}')`).bind(opaqueId(),operator.id,id,pilotId,now,requestId),
  ]);}catch(error){
    if(error instanceof ApiError)throw error;
    throw new ApiError(503,"SHARE_ISSUANCE_UNCERTAIN","Link creation could not be confirmed. List sharing metadata, revoke any uncertain link, then explicitly issue a new one. Do not automatically retry.");
  }
  // Returned once. Never persist the token, response JSON, fragment or Set-Cookie.
  return {shareId:id,reportId,expiresAt:new Date(expiresAt).toISOString(),accessToken:token};
}

export async function revokeReportShare(context:OperatorContext,operator:Operator,pilotId:string,reportId:string,shareId:string,requestId:string){
  const now=context.now?.()??Date.now();
  // Revocation remains possible after retention/erasure denial. It cannot grant access.
  const share=await context.db.prepare("SELECT p.version FROM cm_report_shares s JOIN cm_pilots p ON p.id=s.pilot_id WHERE s.id=? AND s.report_id=? AND s.pilot_id=?")
    .bind(shareId,reportId,pilotId).first<{version:number}>();
  if(!share)throw reportUnavailable();
  await evidenceCommit(context,[
    context.db.prepare(`UPDATE cm_pilots SET version=version+1,updated_at=? WHERE id=? AND version=? AND ${activeAuthor}`)
      .bind(now,pilotId,share.version,operator.id,operator.version),guard(context,operator,requestId,"report_share",shareId,pilotId,now),
    context.db.prepare(`UPDATE cm_report_shares SET revoked_at=coalesce(revoked_at,?),revoked_by_operator_id=coalesce(revoked_by_operator_id,?) WHERE id=? AND report_id=? AND pilot_id=?`)
      .bind(now,operator.id,shareId,reportId,pilotId),guard(context,operator,requestId,"report_share",shareId,pilotId,now),
    context.db.prepare(`INSERT INTO cm_activity_events (id,operator_id,action,resource_type,resource_id,pilot_id,occurred_at,request_id,metadata_json)
      VALUES (?,?,'report_share_revoked','report_share',?,?,?,?,'{}')`).bind(opaqueId(),operator.id,shareId,pilotId,now,requestId),
  ]);
}
