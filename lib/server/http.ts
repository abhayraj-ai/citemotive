export class ApiError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  retryAfter?: number;
  fieldErrors: {field: string; message: string}[];
  constructor(status: number, code: string, message: string, options: {retryable?: boolean; retryAfter?: number; fieldErrors?: {field: string; message: string}[]} = {}) {
    super(message);
    this.status = status; this.code = code; this.retryable = options.retryable ?? false;
    this.retryAfter = options.retryAfter; this.fieldErrors = options.fieldErrors ?? [];
  }
}

export function opaqueId(bytes = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2,"0")).join("");
}

export async function digest(secret: string, value: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const result = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2,"0")).join("");
}

export async function sha256(value: string) {
  const result = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result), b => b.toString(16).padStart(2,"0")).join("");
}

export function apiResponse(body: unknown, status = 200, extra: Record<string,string> = {}) {
  return Response.json(body,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff",...extra}});
}

export function errorResponse(error: unknown, requestId: string) {
  const known = error instanceof ApiError ? error : new ApiError(503,"SERVICE_UNAVAILABLE","We could not confirm the result. Retry safely using the original request key or refresh the resource before making another change.",{retryable:true});
  // Never include thrown database errors, request bodies, credentials or contacts.
  return apiResponse({error:{code:known.code,message:known.message,retryable:known.retryable,fieldErrors:known.fieldErrors},requestId},known.status,known.retryAfter ? {"retry-after":String(known.retryAfter)} : {});
}

export async function boundedJson(request: Request, origin: string, limit = 16384) {
  if (request.headers.get("origin") !== origin) throw new ApiError(403,"ORIGIN_REJECTED","Submit this form from the Citemotive website.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new ApiError(415,"UNSUPPORTED_MEDIA_TYPE","Send an application/json request.");
  if (request.headers.has("content-encoding") && request.headers.get("content-encoding") !== "identity") throw new ApiError(415,"UNSUPPORTED_ENCODING","Compressed request bodies are not supported.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400,"INVALID_JSON","A JSON request body is required.");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read(); if(done) break;
      size += value.byteLength;
      if(size > limit) { await reader.cancel(); throw new ApiError(413,"BODY_TOO_LARGE",`The request exceeds ${limit / 1024} KiB.`); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for(const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;
  } catch(error) {
    if(error instanceof ApiError) throw error;
    throw new ApiError(400,"INVALID_JSON","The request must contain valid UTF-8 JSON.");
  } finally { reader.releaseLock(); }
}
