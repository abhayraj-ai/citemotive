import { inquirySchema, inquiryConsent, type InquiryInput, type InquiryReceipt } from "../inquiry-contract.ts";
import { ApiError, apiResponse, boundedJson, digest, errorResponse, opaqueId, sha256 } from "./http.ts";

const SCOPE = "POST:/api/v1/inquiries";
const HOUR = 3600000;
const DAY = 86400000;
type ReplayBody = { data: InquiryReceipt; requestId: string };
type LeaseRow = {id:string; request_fingerprint:string; state:string; lease_generation:number; lease_until:number; expires_at:number; response_status:number|null; response_json:string|null};
export type InquiryContext = {
  db: Pick<D1Database,"prepare"|"batch">; origin: string;
  // Supplied only by the verified ingress adapter, never from request JSON.
  networkIdentity: string; secret: string; now?: () => number;
};
export type InquiryLease = {id:string; generation:number};

function assertion(db: Pick<D1Database,"prepare"|"batch">, resourceId: string, requestId: string, now: number) {
  // MUST immediately follow the conditional mutation it checks, inside batch.
  return db.prepare(`INSERT INTO cm_activity_events
    (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json)
    VALUES (?,'mutation_assertion','inquiry',?,?,?,json_object('guardPassed',CASE WHEN changes() = 1 THEN 1 ELSE 0 END))`)
    .bind(opaqueId(),resourceId,now,requestId);
}

export async function consumeInquiryQuota(context: InquiryContext, now: number) {
  const rules = [
    {name:"inquiry_network_hour",size:HOUR,limit:5,subject:context.networkIdentity},
    {name:"inquiry_global_day",size:DAY,limit:100,subject:"global"},
  ];
  for (const rule of rules) {
    const start = Math.floor(now / rule.size) * rule.size;
    const subject = await digest(context.secret,JSON.stringify(["quota",rule.name,start,rule.subject]));
    const row = await context.db.prepare(`INSERT INTO cm_rate_limit_buckets
      (rule,subject_digest,window_start,window_end,count,expires_at) VALUES (?,?,?,?,1,?)
      ON CONFLICT(rule,subject_digest,window_start) DO UPDATE SET count=count+1 WHERE count < ?
      RETURNING count`).bind(rule.name,subject,start,start+rule.size,start+rule.size+DAY,rule.limit).first();
    if (!row) throw new ApiError(429,"RATE_LIMITED","Too many submissions. Please try again later.",{retryable:true,retryAfter:Math.max(1,Math.ceil((start+rule.size-now)/1000))});
  }
}

export async function reserveOperation<T = ReplayBody>(db: Pick<D1Database,"prepare"|"batch">, keyDigest: string, fingerprint: string, now: number, scope = SCOPE): Promise<{lease:InquiryLease}|{replay:T;status:number}> {
  const inserted = await db.prepare(`INSERT INTO cm_idempotency_records
    (id,scope,key_digest,request_fingerprint,state,lease_generation,lease_until,created_at,expires_at)
    VALUES (?,?,?,?,'reserved',1,?,?,?) ON CONFLICT(scope,key_digest) DO NOTHING RETURNING id,lease_generation`)
    .bind(opaqueId(),scope,keyDigest,fingerprint,now+60000,now,now+DAY).first<{id:string;lease_generation:number}>();
  if (inserted) return {lease:{id:inserted.id,generation:inserted.lease_generation}};
  const existing = await db.prepare("SELECT * FROM cm_idempotency_records WHERE scope=? AND key_digest=?").bind(scope,keyDigest).first<LeaseRow>();
  if (!existing) throw new ApiError(503,"SERVICE_UNAVAILABLE","Retry this submission with the same request key.",{retryable:true});
  if (existing.expires_at <= now) throw new ApiError(409,"IDEMPOTENCY_EXPIRED","The retry window has expired. Check whether this request was received before submitting a new one.");
  if (existing.request_fingerprint !== fingerprint) throw new ApiError(409,"IDEMPOTENCY_CONFLICT","This request key was already used with different details.");
  if (existing.state === "completed" && existing.response_json && existing.response_status) return {replay:JSON.parse(existing.response_json) as T,status:existing.response_status};
  if (existing.state === "reserved" && existing.lease_until > now) throw new ApiError(409,"REQUEST_IN_PROGRESS","This submission is still being processed. Retry with the same request key.",{retryable:true,retryAfter:Math.max(1,Math.ceil((existing.lease_until-now)/1000))});
  const replacement = await db.prepare(`UPDATE cm_idempotency_records SET lease_generation=lease_generation+1,state='reserved',lease_until=?
    WHERE id=? AND lease_generation=? AND state != 'completed' AND expires_at>? AND (state='retryable' OR lease_until<=?)
    RETURNING id,lease_generation`).bind(now+60000,existing.id,existing.lease_generation,now,now).first<{id:string;lease_generation:number}>();
  if (!replacement) throw new ApiError(409,"REQUEST_IN_PROGRESS","Another request is processing this submission.",{retryable:true,retryAfter:2});
  return {lease:{id:replacement.id,generation:replacement.lease_generation}};
}
export const reserveInquiry = reserveOperation;

export async function commitInquiry(db: Pick<D1Database,"prepare"|"batch">, input: InquiryInput, lease: InquiryLease, requestId: string, now: number): Promise<ReplayBody> {
  const id = opaqueId();
  const receipt: ReplayBody = {data:{receiptId:opaqueId(),receivedAt:new Date(now).toISOString(),status:"received"},requestId};
  const consentDigest = await sha256(inquiryConsent.text);
  const consent = await db.prepare("SELECT id FROM cm_consent_versions WHERE id=? AND purpose='inquiry_handling' AND text_digest=? AND retired_at IS NULL AND published_at<=?")
    .bind(input.consent.textVersion,consentDigest,now).first();
  if (!consent) throw new ApiError(503,"CONSENT_UNAVAILABLE","Inquiry intake is not ready. Your details have not been saved.");
  if (input.auditId) {
    const audit = await db.prepare("SELECT id FROM cm_public_audits WHERE id=? AND website_origin=? AND expires_at>? AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=cm_public_audits.id AND d.authorized_by IS NOT NULL AND d.state!='requested')").bind(input.auditId,input.websiteUrl,now).first();
    if (!audit) throw new ApiError(422,"INVALID_AUDIT","The linked audit is unavailable. Remove the audit reference and retry.",{fieldErrors:[{field:"auditId",message:"Audit unavailable or expired."}]});
  }
  await db.batch([
    db.prepare(`INSERT INTO cm_inquiries
      (id,receipt_id,name,email,website_origin,challenge,audit_id,consent_version_id,consent_accepted_at,status,version,created_at,updated_at,last_meaningful_activity_at)
      SELECT ?,?,?,?,?,?,?,?,?,'new',1,?,?,?
      WHERE EXISTS (SELECT 1 FROM cm_idempotency_records WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?)
      AND EXISTS (SELECT 1 FROM cm_consent_versions WHERE id=? AND purpose='inquiry_handling' AND text_digest=? AND retired_at IS NULL AND published_at<=?)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM cm_public_audits WHERE id=? AND website_origin=? AND expires_at>? AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=cm_public_audits.id AND d.authorized_by IS NOT NULL AND d.state!='requested')))`)
      .bind(id,receipt.data.receiptId,input.name,input.email,input.websiteUrl,input.challenge,input.auditId??null,input.consent.textVersion,now,now,now,now,
        lease.id,lease.generation,now,now,input.consent.textVersion,consentDigest,now,input.auditId??null,input.auditId??null,input.websiteUrl,now),
    assertion(db,id,requestId,now),
    db.prepare(`UPDATE cm_idempotency_records SET state='completed',resource_type='inquiry',resource_id=?,response_status=201,response_json=?
      WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?`)
      .bind(id,JSON.stringify(receipt),lease.id,lease.generation,now,now),
    assertion(db,id,requestId,now),
  ]);
  return receipt;
}

export async function handleInquiry(request: Request, context: InquiryContext): Promise<Response> {
  const requestId = opaqueId(); let lease: InquiryLease|undefined;
  const now = context.now ?? Date.now;
  try {
    if (context.secret.length < 32 || !context.networkIdentity) throw new ApiError(503,"INTAKE_UNAVAILABLE","Inquiry intake is not ready.");
    const raw = await boundedJson(request,context.origin);
    const parsed = inquirySchema.safeParse(raw);
    if (!parsed.success) throw new ApiError(422,"VALIDATION_ERROR","Check the highlighted inquiry details.",{fieldErrors:parsed.error.issues.map(issue=>({field:issue.path.join("."),message:issue.message}))});
    const key = request.headers.get("idempotency-key");
    if (!key || !/^[a-zA-Z0-9_-]{32,128}$/.test(key)) throw new ApiError(400,"IDEMPOTENCY_KEY_REQUIRED","Use a random request key with at least 32 characters.");
    await consumeInquiryQuota(context,now());
    const keyHash = await digest(context.secret,JSON.stringify(["key",SCOPE,key]));
    const fingerprint = await digest(context.secret,JSON.stringify(["body",SCOPE,parsed.data]));
    const reservation = await reserveInquiry(context.db,keyHash,fingerprint,now());
    if ("replay" in reservation) return apiResponse(reservation.replay,reservation.status);
    lease = reservation.lease;
    const result = await commitInquiry(context.db,parsed.data,lease,requestId,now());
    return apiResponse(result,201);
  } catch(error) {
    if (lease) {
      // Does not overwrite a completed receipt, including an uncertain success.
      try { await context.db.prepare("UPDATE cm_idempotency_records SET state='retryable' WHERE id=? AND lease_generation=? AND state='reserved'").bind(lease.id,lease.generation).run(); } catch { /* Preserve original error; the bounded lease can expire. */ }
    }
    return errorResponse(error,requestId);
  }
}
