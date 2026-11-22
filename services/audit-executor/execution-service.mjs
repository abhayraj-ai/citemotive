import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { collectWebsite } from "./collect-website.mjs";
import { executionInputSchema, executionResultSchema } from "./execution-contract.mjs";
import { DestinationPolicyError } from "./destination-policy.mjs";
import { executionPath } from "../../lib/audit-execution-contract.ts";

export { executionPath };
const hash = value => createHash("sha256").update(value).digest("hex");
const keyName = /^[a-z0-9-]{1,32}$/;
const token = /^[a-f0-9]{32}$/;
export function executionSignature({ body, keyId, issuedAt, nonce, key }) {
  return createHmac("sha256", key).update(["audit-execution-v1", "POST", executionPath, keyId, String(issuedAt), nonce, hash(body)].join("\n")).digest("hex");
}
const reply = (status, body, retryAfter) => new Response(JSON.stringify(body), { status, headers: {
  "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff",
  ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
} });
const failure = (status, code, retryAfter) => reply(status, { error: { code, message: "Audit execution could not be completed." } }, retryAfter);

async function readBody(request) {
  if (request.headers.get("content-type") !== "application/json" || request.headers.has("content-encoding")) throw new Error("Invalid body");
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > 4096)) throw new Error("Invalid body");
  if (!request.body) throw new Error("Missing body");
  const reader = request.body.getReader();
  let timer, abort;
  const interruption = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Body deadline")), 1000);
    abort = () => reject(new Error("Body cancelled"));
    request.signal.addEventListener("abort", abort, { once: true });
    if (request.signal.aborted) abort();
  });
  const chunks = []; let bytes = 0;
  try {
    while (true) {
      const result = await Promise.race([reader.read(), interruption]);
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 4096) throw new Error("Body limit");
      chunks.push(result.value);
    }
    return Buffer.concat(chunks, bytes);
  } finally {
    clearTimeout(timer); request.signal.removeEventListener("abort", abort);
    void reader.cancel().catch(() => {});
    try { reader.releaseLock(); } catch {}
  }
}

// Local Web Request/Response handler, not a listening or activated HTTP server.
// The collector override is a trusted test dependency, never request input.
export async function handleExecution(request, context = {}) {
  const { environment, keyRing, store, now = Date.now, execute = collectWebsite } = context;
  if (environment !== "isolated-local" || !(keyRing instanceof Map) || !keyRing.size ||
      [...keyRing].some(([name, key]) => !keyName.test(name) || !Buffer.isBuffer(key) || key.length < 32) || !store) return failure(503, "EXECUTION_UNAVAILABLE");
  const route = new URL(request.url);
  if (route.pathname !== executionPath || route.search) return failure(404, "EXECUTION_NOT_FOUND");
  if (request.method !== "POST") return failure(405, "EXECUTION_METHOD");
  const keyId = request.headers.get("x-citemotive-key-id") ?? "";
  const issued = request.headers.get("x-citemotive-issued-at") ?? "";
  const nonce = request.headers.get("x-citemotive-nonce") ?? "";
  const signature = request.headers.get("x-citemotive-signature") ?? "";
  if (!keyName.test(keyId) || !keyRing.has(keyId) || !/^\d{13}$/.test(issued) || !token.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return failure(401, "EXECUTION_UNAUTHORIZED");
  let bytes;
  try { bytes = await readBody(request); } catch { return failure(400, "EXECUTION_INPUT"); }
  const currentKey = keyRing.get(keyId);
  if (!Buffer.isBuffer(currentKey) || currentKey.length < 32) return failure(401, "EXECUTION_UNAUTHORIZED");
  const expected = executionSignature({ body: bytes, keyId, issuedAt: issued, nonce, key: currentKey });
  if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"))) return failure(401, "EXECUTION_UNAUTHORIZED");
  let input;
  try { input = executionInputSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))); }
  catch { return failure(400, "EXECUTION_INPUT"); }
  const issuedAt = Number(issued), time = now();
  if (!Number.isSafeInteger(time) || issuedAt > time + 5000 || input.expiresAt <= time || input.expiresAt <= issuedAt || input.expiresAt - issuedAt > 20000) return failure(401, "EXECUTION_EXPIRED");
  const nonceHash = hash(nonce), requestHash = hash(input.requestId);
  try { store.admit({ nonceHash, requestHash, now: time }); }
  catch (error) {
    if (error.code === "EXECUTION_REPLAYED") return failure(409, error.code);
    if (error.code === "EXECUTION_BUSY") return failure(429, error.code, 1);
    if (error.code === "EXECUTION_QUOTA") return failure(429, error.code, Math.max(1, Math.ceil((86400000 - time % 86400000) / 1000)));
    return failure(503, "EXECUTION_UNAVAILABLE");
  }
  let response;
  try {
    const remaining = Math.min(20000, input.expiresAt - now());
    if (remaining < 1) throw Object.assign(new Error(), { code: "AUDIT_TIMEOUT" });
    const result = executionResultSchema.parse(await execute(input.websiteUrl, { signal: request.signal, scanMs: remaining }));
    if (request.signal.aborted) throw Object.assign(new Error(), { code: "AUDIT_CANCELLED" });
    if (result.websiteUrl !== input.websiteUrl || Date.parse(result.checkedAt) < issuedAt - 5000 || Date.parse(result.checkedAt) > now() + 5000 ||
        result.sources.some(source => source.observedAt && Date.parse(source.observedAt) < issuedAt - 5000)) throw new Error("Invalid correlation");
    const body = { version: "audit-execution-v1", requestId: input.requestId, data: result };
    if (Buffer.byteLength(JSON.stringify(body)) > 65536) throw new Error("Response limit");
    response = reply(200, body);
  } catch (error) {
    if (error instanceof DestinationPolicyError) response = failure(422, "UNSUPPORTED_DESTINATION");
    else if (error.code === "AUDIT_TIMEOUT") response = failure(504, "AUDIT_TIMEOUT");
    else if (error.code === "AUDIT_CANCELLED") response = failure(409, "EXECUTION_CANCELLED");
    else response = failure(503, "EXECUTION_UNAVAILABLE");
  }
  try { store.finish(nonceHash); } catch { return failure(503, "EXECUTION_UNAVAILABLE"); }
  return response;
}
