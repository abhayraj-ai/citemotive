import { test } from "node:test";
import assert from "node:assert/strict";
import { DestinationPolicyError, destinationUrl, isAllowedAddress, planDestination } from "../services/audit-executor/destination-policy.mjs";
import { createPinnedRequestOptions } from "../services/audit-executor/pinned-request.mjs";

// Address strings are policy fixtures only. No DNS or network requests occur.
const public4 = { address: "93.184.216.34", family: 4 };
const public6 = { address: "2606:4700:4700::1111", family: 6 };
const site = "https://audit.example.com/robots.txt";

test("destination policy rejects IPv4 special-purpose ranges and encoded forms", () => {
  for (const ip of [
    "0.0.0.0", "0.255.255.255", "10.0.0.1", "100.64.0.0", "100.127.255.255",
    "127.0.0.1", "127.255.255.255", "169.254.169.254", "172.16.0.0", "172.31.255.255",
    "192.0.0.9", "192.0.2.1", "192.31.196.1", "192.52.193.1", "192.88.99.2",
    "192.168.1.1", "192.175.48.1", "198.18.0.0", "198.19.255.255", "198.51.100.1",
    "203.0.113.1", "224.0.0.0", "239.255.255.255", "240.0.0.1", "255.255.255.255",
    "2130706433", "127.1", "0177.0.0.1", "0x7f000001", "93.184.216.034", "1.2.3.256",
    " 93.184.216.34", "93.184.216.34\n", "", null, {},
  ]) assert.equal(isAllowedAddress(ip), false, String(ip));
  for (const ip of [public4.address, "100.63.255.255", "100.128.0.0", "172.15.255.255", "172.32.0.0", "198.20.0.0", "203.0.114.1"])
    assert.equal(isAllowedAddress(ip), true, ip);
});

test("destination policy rejects special, mapped and non-global IPv6", () => {
  for (const ip of [
    "::", "::1", "::ffff:127.0.0.1", "::ffff:93.184.216.34", "::ffff:5db8:d822",
    "64:ff9b::5db8:d822", "64:ff9b:1::1", "100::1", "100:0:0:1::1",
    "2001::1", "2001:1::1", "2001:2::1", "2001:3::1", "2001:4:112::1",
    "2001:20::1", "2001:30::1", "2001:1ff:ffff::1", "2001:db8::1", "2002:5db8:d822::1",
    "2620:4f:8000::1", "3fff::1", "3fff:fff:ffff::1", "5f00::1", "fc00::1", "fd00::1",
    "fe80::1", "ff02::1", "2606:4700::1111%en0", "2001:::1", "[2606:4700::1111]",
  ]) assert.equal(isAllowedAddress(ip), false, ip);
  for (const ip of [public6.address, "2001:4860:4860::8888", "2001:200::1", "2A00:1450:4001::1"])
    assert.equal(isAllowedAddress(ip), true, ip);
});

test("destination URLs forbid literals, credentials, custom ports and special names", () => {
  for (const url of [
    "http://audit.example.com/", "https://127.1/", "https://2130706433/", "https://0x7f000001/",
    "https://93.184.216.34/", "https://[2606:4700::1111]/", "https://a:b@audit.example.com/",
    "https://audit.example.com:8443/", "https://audit.example.com./", "https://host.local/",
    "https://host.example/", "https://localhost/", "https://host.arpa/", "https://host.internal/",
    "https://audit.example.com/#fragment", "https://audit.example.com/\n", "https://audit.example.com\\foo/",
    "https://" + "x".repeat(64) + ".com/", "https://audit.example.com/" + "x".repeat(2048), null,
  ]) assert.throws(() => destinationUrl(url), DestinationPolicyError, String(url));
  assert.equal(destinationUrl("https://AUDIT.example.com:443/robots.txt").href, site);
});

test("all supplied DNS answers must be public, bounded, valid and family-consistent", () => {
  for (const answers of [
    [], null, [null], [{ address: "garbage", family: 4 }], [{ ...public4, family: 6 }],
    [{ ...public6, family: 4 }], [{ ...public4, family: "4" }],
    [public4, { address: "127.0.0.1", family: 4 }],
    [public4, public6, { address: "fc00::1", family: 6 }], Array(33).fill(public4),
  ]) assert.throws(() => planDestination(site, answers), DestinationPolicyError);
  assert.equal(planDestination(site, [public4, public6]).address, public4.address);
  assert.equal(planDestination(site, [public6, public4]).family, 6);
});

test("pinning copies the checked address and never consults changed resolver answers", async () => {
  const answers = [{ ...public4 }, { ...public6 }];
  const options = createPinnedRequestOptions(site, answers);
  try {
    answers[0].address = "127.0.0.1";
    answers.splice(0, answers.length, { address: "169.254.169.254", family: 4 });
    assert.equal(Object.isFrozen(options), true);
    const lookup = (host, flags = {}) => new Promise((resolve, reject) => options.lookup(host, flags,
      (error, address, family) => error ? reject(error) : resolve({ address, family })));
    assert.deepEqual(await lookup("audit.example.com"), { address: public4.address, family: 4 });
    assert.deepEqual((await lookup("audit.example.com", { all: true })).address, [public4]);
    await assert.rejects(lookup("other.example.com"), DestinationPolicyError);
    assert.throws(() => { options.hostname = "evil.example.com"; }, TypeError);
  } finally { options.agent.destroy(); }
});

test("HTTPS options preserve Host/SNI, TLS verification and per-request agent isolation", () => {
  const first = createPinnedRequestOptions(site, [public6]);
  const second = createPinnedRequestOptions(site, [public6]);
  try {
    assert.notEqual(first.agent, second.agent);
    assert.equal(first.servername, "audit.example.com");
    assert.equal(first.headers.host, first.servername);
    assert.equal(first.hostname, first.servername);
    assert.equal(first.rejectUnauthorized, true);
    assert.equal(first.agent.options.rejectUnauthorized, true);
    assert.equal(first.agent.options.keepAlive, false);
    assert.deepEqual(first.agent.options.proxyEnv, {});
    assert.equal(first.agent.maxCachedSessions, 0);
    assert.equal(first.autoSelectFamily, false);
    assert.equal(first.family, 6);
    assert.equal(first.port, 443);
    assert.equal(first.headers["accept-encoding"], "identity");
    assert.equal(first.headers.authorization, undefined);
    assert.equal(first.headers.cookie, undefined);
    assert.equal(first.maxHeaderSize, 16384);
    // Certificate identity matching only; chain trust requires later real TLS tests.
    assert.equal(first.checkServerIdentity("127.0.0.1", { subjectaltname: "DNS:audit.example.com" }), undefined);
    assert.equal(first.checkServerIdentity("audit.example.com", { subjectaltname: "DNS:other.example.com" }).code, "ERR_TLS_CERT_ALTNAME_INVALID");
  } finally { first.agent.destroy(); second.agent.destroy(); }
});
