import { Agent } from "node:https";
import { checkServerIdentity } from "node:tls";
import { DestinationPolicyError, planDestination } from "./destination-policy.mjs";

// Request options for bounded-transport.mjs. Never wire this helper alone into
// the app as a safe-fetch implementation; it does not enforce lifecycle limits.
export function createPinnedRequestOptions(input, answers) {
  const plan = planDestination(input, answers);
  const url = new URL(plan.url);
  const verifyIdentity = (_hostname, certificate) => checkServerIdentity(plan.hostname, certificate);
  const lookup = (hostname, options, callback) => {
    if (typeof options === "function") { callback = options; options = {}; }
    if (hostname !== plan.hostname) {
      callback(new DestinationPolicyError());
      return;
    }
    // No second resolver call, family fallback or alternative unchecked answer.
    if (options?.all) callback(null, [{ address: plan.address, family: plan.family }]);
    else callback(null, plan.address, plan.family);
  };
  // A fresh non-pooling agent; ignore ambient proxy variables and globalAgent.
  // destroy() remains the future dispatcher's responsibility on every exit.
  const agent = new Agent({
    keepAlive: false, maxSockets: 1, maxTotalSockets: 1, maxCachedSessions: 0,
    proxyEnv: {}, rejectUnauthorized: true, checkServerIdentity: verifyIdentity,
  });
  return Object.freeze({
    protocol: "https:", hostname: plan.hostname, port: 443,
    path: url.pathname + url.search, method: "GET",
    family: plan.family, autoSelectFamily: false, lookup,
    servername: plan.hostname, rejectUnauthorized: true,
    checkServerIdentity: verifyIdentity,
    minVersion: "TLSv1.2", maxHeaderSize: 16 * 1024,
    insecureHTTPParser: false, agent,
    headers: Object.freeze({
      host: plan.hostname,
      "user-agent": "CitemotiveAudit/1.0 (public website technical audit)",
      accept: "text/html,application/xml,text/plain;q=0.9",
      "accept-encoding": "identity",
      connection: "close",
    }),
  });
}
