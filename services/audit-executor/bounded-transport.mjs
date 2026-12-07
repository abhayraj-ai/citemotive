import https from "node:https";
import { Resolver } from "node:dns/promises";
import { createGunzip, createInflate, createBrotliDecompress } from "node:zlib";
import { destinationUrl, DestinationPolicyError } from "./destination-policy.mjs";
import { createPinnedRequestOptions } from "./pinned-request.mjs";

const RESOURCE_BYTES = 1024 * 1024;
// Fixed, reviewed profiles. Callers pick a name; they cannot supply numbers.
// "website": homepage, robots.txt and one sitemap.
// "store": homepage, robots.txt, sitemap, one child product sitemap, the public
// catalog and three product pages (Agent Shelf readiness scan).
const PROFILES = Object.freeze({
  website: Object.freeze({ resources: 3, scanBytes: 3 * RESOURCE_BYTES, maxScanMs: 20000 }),
  store: Object.freeze({ resources: 8, scanBytes: 6 * RESOURCE_BYTES, maxScanMs: 40000 }),
});
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const messages = {
  AUDIT_CANCELLED: "Audit collection was cancelled.",
  AUDIT_SCAN_TIMEOUT: "Audit collection exceeded its deadline.",
  AUDIT_REQUEST_TIMEOUT: "A website request exceeded its deadline.",
  AUDIT_DNS_UNAVAILABLE: "Website addresses could not be verified.",
  AUDIT_FETCH_UNAVAILABLE: "A website resource could not be retrieved.",
  AUDIT_RESOURCE_LIMIT: "A website resource exceeded its size limit.",
  AUDIT_SCAN_LIMIT: "Audit collection exceeded its total size limit.",
  AUDIT_ENCODING_UNSUPPORTED: "A website resource used an unsupported encoding.",
  AUDIT_REDIRECT_LIMIT: "A website resource redirected too many times.",
  AUDIT_TRANSPORT_STATE: "Audit collection is not available in this state.",
};
export class TransportError extends Error {
  constructor(code) { super(messages[code]); this.name = "TransportError"; this.code = code; }
}

function signalFailure(signal) {
  return signal.reason instanceof TransportError ? signal.reason : new TransportError("AUDIT_CANCELLED");
}

// Own a resolver per hop; never mutate global DNS settings or reuse a lookup
// after validation. ENODATA alone means an absent family, not a resolver failure.
export async function resolveAddresses(hostname, signal) {
  if (signal.aborted) throw signalFailure(signal);
  const resolver = new Resolver({ timeout: 4000, tries: 1 });
  let abort;
  const aborted = new Promise((_, reject) => {
    abort = () => { resolver.cancel(); reject(signalFailure(signal)); };
    signal.addEventListener("abort", abort, { once: true });
  });
  const family = async (method, number) => {
    try {
      const values = await resolver[method](hostname);
      if (!Array.isArray(values) || values.length > 32) throw new Error("Invalid DNS answer");
      return values.map(address => ({ address, family: number }));
    } catch (error) {
      if (error?.code === "ENODATA") return [];
      throw new TransportError("AUDIT_DNS_UNAVAILABLE");
    }
  };
  try {
    const result = await Promise.race([Promise.all([family("resolve4", 4), family("resolve6", 6)]), aborted]);
    if (signal.aborted) throw signalFailure(signal);
    return result.flat();
  } finally {
    signal.removeEventListener("abort", abort);
    resolver.cancel();
  }
}

function readResponse(options, signal, checkDeadline, consume) {
  return new Promise((resolve, reject) => {
    let request, response, decoder, settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      response?.destroy();
      decoder?.destroy();
      request?.destroy();
      if (error) reject(error); else resolve(value);
    };
    const abort = () => finish(signalFailure(signal));
    const unavailable = () => finish(new TransportError("AUDIT_FETCH_UNAVAILABLE"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { abort(); return; }
    try {
      checkDeadline();
      request = https.request(options, incoming => {
        response = incoming;
        incoming.on("error", unavailable);
        incoming.on("aborted", unavailable);
        try {
          checkDeadline();
          const status = incoming.statusCode;
          if (!Number.isInteger(status) || status < 200 || status > 599) throw new TransportError("AUDIT_FETCH_UNAVAILABLE");
          // Do not retain Set-Cookie, authentication challenges or arbitrary headers.
          const headers = {
            contentType: incoming.headers["content-type"] ?? "",
            xRobotsTag: incoming.headers["x-robots-tag"] ?? "",
          };
          if (REDIRECTS.has(status)) {
            const location = incoming.headers.location;
            if (typeof location !== "string" || !location || location.length > 2048) throw new TransportError("AUDIT_FETCH_UNAVAILABLE");
            finish(null, { status, location, headers, text: "", bytes: 0 });
            return;
          }
          const encoding = (incoming.headers["content-encoding"] ?? "identity").toLowerCase().trim();
          if (!["identity", "gzip", "deflate", "br"].includes(encoding)) throw new TransportError("AUDIT_ENCODING_UNSUPPORTED");
          const length = incoming.headers["content-length"];
          if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > RESOURCE_BYTES)) throw new TransportError("AUDIT_RESOURCE_LIMIT");
          const chunks = [];
          let encoded = 0, bytes = 0;
          incoming.on("data", chunk => {
            encoded += chunk.length;
            if (encoded > RESOURCE_BYTES) finish(new TransportError("AUDIT_RESOURCE_LIMIT"));
          });
          decoder = encoding === "gzip" ? createGunzip({ chunkSize: 16384 }) :
            encoding === "deflate" ? createInflate({ chunkSize: 16384 }) :
            encoding === "br" ? createBrotliDecompress({ chunkSize: 16384 }) : null;
          const decoded = decoder ?? incoming;
          decoded.on("error", unavailable);
          decoded.on("data", chunk => {
            if (settled) return;
            try {
              checkDeadline();
              consume(chunk.length);
              bytes += chunk.length;
              chunks.push(chunk);
            } catch (error) { finish(error); }
          });
          decoded.on("end", () => {
            if (settled) return;
            try {
              checkDeadline();
              if (!incoming.complete) throw new TransportError("AUDIT_FETCH_UNAVAILABLE");
              finish(null, { status, headers, text: Buffer.concat(chunks, bytes).toString("utf8"), bytes });
            } catch (error) { finish(error); }
          });
          if (decoder) incoming.pipe(decoder);
        } catch (error) { finish(error); }
      });
      request.on("error", unavailable);
      request.on("upgrade", (_response, socket) => { socket.destroy(); unavailable(); });
      request.on("connect", (_response, socket) => { socket.destroy(); unavailable(); });
      request.end();
    } catch (error) { finish(error); }
  });
}

// Internal service API, never a public URL-fetch endpoint. Call dispose() in the
// owning scan's finally block. Limits can only be lowered by trusted local code.
export function createScanTransport(config = {}) {
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(key => !["signal", "scanMs", "requestMs", "profile"].includes(key))) throw new TransportError("AUDIT_TRANSPORT_STATE");
  const { signal, profile: profileName = "website" } = config;
  if (typeof profileName !== "string" || !Object.hasOwn(PROFILES, profileName)) throw new TransportError("AUDIT_TRANSPORT_STATE");
  const profile = PROFILES[profileName];
  const { scanMs = Math.min(20000, profile.maxScanMs), requestMs = 5000 } = config;
  if (signal !== undefined && !(signal instanceof AbortSignal)) throw new TransportError("AUDIT_TRANSPORT_STATE");
  if (!Number.isInteger(scanMs) || scanMs < 1 || scanMs > profile.maxScanMs ||
      !Number.isInteger(requestMs) || requestMs < 1 || requestMs > 5000) throw new TransportError("AUDIT_TRANSPORT_STATE");
  const controller = new AbortController();
  const end = performance.now() + scanMs;
  let disposed = false, busy = false, resources = 0, bytes = 0, requests = 0;
  const cancel = () => controller.abort(new TransportError("AUDIT_CANCELLED"));
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(() => controller.abort(new TransportError("AUDIT_SCAN_TIMEOUT")), scanMs);
  const checkScan = () => {
    if (performance.now() >= end && !controller.signal.aborted) controller.abort(new TransportError("AUDIT_SCAN_TIMEOUT"));
    if (controller.signal.aborted) throw signalFailure(controller.signal);
  };
  return Object.freeze({
    get usage() { return Object.freeze({ resources, requests, decodedBytes: bytes }); },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      cancel();
    },
    async fetch(input) {
      if (disposed || busy || resources >= profile.resources) throw new TransportError("AUDIT_TRANSPORT_STATE");
      checkScan();
      let current = destinationUrl(input).href, resourceBytes = 0;
      const redirects = [];
      resources++;
      busy = true;
      try {
        for (let hop = 0; hop <= 3; hop++) {
          checkScan();
          const url = destinationUrl(current);
          const hopController = new AbortController();
          const hopEnd = Math.min(end, performance.now() + requestMs);
          const hopSignal = AbortSignal.any([controller.signal, hopController.signal]);
          const hopTimer = setTimeout(() => {
            if (hopEnd === end) controller.abort(new TransportError("AUDIT_SCAN_TIMEOUT"));
            else hopController.abort(new TransportError("AUDIT_REQUEST_TIMEOUT"));
          }, Math.max(1, Math.ceil(hopEnd - performance.now())));
          const checkDeadline = () => {
            checkScan();
            if (performance.now() >= hopEnd && !hopSignal.aborted) hopController.abort(new TransportError("AUDIT_REQUEST_TIMEOUT"));
            if (hopSignal.aborted) throw signalFailure(hopSignal);
          };
          let options;
          try {
            const answers = await resolveAddresses(url.hostname, hopSignal);
            checkDeadline();
            options = createPinnedRequestOptions(current, answers);
            requests++;
            const response = await readResponse(options, hopSignal, checkDeadline, size => {
              resourceBytes += size;
              bytes += size;
              if (bytes > profile.scanBytes) {
                controller.abort(new TransportError("AUDIT_SCAN_LIMIT"));
                throw signalFailure(controller.signal);
              }
              if (resourceBytes > RESOURCE_BYTES) throw new TransportError("AUDIT_RESOURCE_LIMIT");
            });
            checkDeadline();
            if (response.location !== undefined) {
              if (hop === 3) throw new TransportError("AUDIT_REDIRECT_LIMIT");
              try {
                const next = destinationUrl(new URL(response.location, current).href).href;
                redirects.push(Object.freeze({ from: current, to: next, httpStatus: response.status }));
                current = next;
              }
              catch { throw new DestinationPolicyError(); }
              continue;
            }
            return Object.freeze({ ...response, url: current, redirects: Object.freeze(redirects) });
          } finally {
            clearTimeout(hopTimer);
            options?.agent.destroy();
          }
        }
      } catch (error) {
        if (error instanceof TransportError || error instanceof DestinationPolicyError) throw error;
        throw new TransportError("AUDIT_FETCH_UNAVAILABLE");
      } finally { busy = false; }
    },
  });
}
