import { BlockList, isIP } from "node:net";

// Conservative snapshot of the IANA special-purpose registries, reviewed
// 2026-09-23. Intentionally reject even globally reachable special assignments.
// See docs/implementation/audit-transport-foundation.md for sources/update gates.
const denied4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.31.196.0", 24],
  ["192.52.193.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["192.175.48.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
]) denied4.addSubnet(address, prefix, "ipv4");

const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const denied6 = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16],
  ["2620:4f:8000::", 48], ["3fff::", 20],
]) denied6.addSubnet(address, prefix, "ipv6");

export class DestinationPolicyError extends Error {
  constructor() {
    // No URLs, addresses or DNS internals in errors crossing the service boundary.
    super("Audit destination is not permitted.");
    this.name = "DestinationPolicyError";
  }
}

export function isAllowedAddress(address) {
  if (typeof address !== "string" || address.includes("%")) return false;
  const family = isIP(address);
  if (family === 4) return !denied4.check(address, "ipv4");
  return family === 6 && global6.check(address, "ipv6") && !denied6.check(address, "ipv6");
}

export function destinationUrl(input) {
  if (typeof input !== "string" || input.length > 2048 || /[\s\\]/u.test(input)) {
    throw new DestinationPolicyError();
  }
  let url;
  try { url = new URL(input); } catch { throw new DestinationPolicyError(); }
  const host = url.hostname;
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      host.length > 253 || isIP(host) ||
      !/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
      /\.(local|internal|localhost|test|invalid|example|onion|arpa|home|lan)$/.test(host)) {
    throw new DestinationPolicyError();
  }
  return url;
}

// The resolver must collect both address families. This function validates its
// entire supplied snapshot, not just the address eventually selected.
export function planDestination(input, answers) {
  const url = destinationUrl(input);
  if (!Array.isArray(answers) || !answers.length || answers.length > 32 ||
      answers.some(answer => !answer || !isAllowedAddress(answer.address) ||
        answer.family !== isIP(answer.address))) throw new DestinationPolicyError();
  // Copy primitives so mutation of a resolver-owned array cannot rebind a plan.
  return Object.freeze({
    url: url.href, hostname: url.hostname,
    address: answers[0].address, family: answers[0].family,
  });
}
