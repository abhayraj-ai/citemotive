import { test } from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import net from "node:net";
import dgram from "node:dgram";
import { Resolver } from "node:dns/promises";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gzipSync, deflateSync, brotliCompressSync } from "node:zlib";
import { createScanTransport } from "../services/audit-executor/bounded-transport.mjs";
import { collectWebsite } from "../services/audit-executor/collect-website.mjs";
import { demoFixtures } from "../lib/demo-fixtures.ts";
import { randomBytes } from "node:crypto";
import { openLocalAdmissionStore } from "../services/audit-executor/local-admission-store.mjs";
import { handleExecution, executionSignature, executionPath } from "../services/audit-executor/execution-service.mjs";
import { startLocalExecutionServer } from "../services/audit-executor/local-http-server.mjs";
import { createAuditExecutionClient } from "../lib/server/audit-execution-client.ts";
import { Miniflare } from "miniflare";
import { handleAuditCreation } from "../lib/server/audit-creation.ts";
import { readPublicAudit } from "../lib/server/public-audits.ts";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId, sha256 } from "../lib/server/http.ts";
import { reportableAudit } from "../lib/server/report-sources.ts";

const execute = promisify(execFile);
const listen = server => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const close = server => new Promise(resolve => server.close(resolve));
const mib = 1024 * 1024;
const publicIP = "93.184.216.34"; // Test data: never contacted.
const origin = "https://audit.example.com";
const errorCode = code => error => { assert.equal(error.code, code); assert.ok(!error.message.includes(origin)); return true; };

test("bounded audit transport over disposable local TLS targets", { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-tls-"));
  let server, proxy, dnsServer;
  const sockets = new Set();
  const envNames = ["HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NODE_USE_ENV_PROXY"];
  const previousEnv = Object.fromEntries(envNames.map(name => [name, process.env[name]]));
  try {
    // Only disposable files, never the OS trust store. No certificate is committed.
    await execute("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-keyout", join(directory, "key.pem"), "-out", join(directory, "cert.pem"),
      "-subj", "/CN=*.example.com", "-addext", "subjectAltName=DNS:*.example.com"]);
    const key = await readFile(join(directory, "key.pem")), cert = await readFile(join(directory, "cert.pem"));
    const observed = [], lookups = [], agents = [];
    let proxyCalls = 0, dns4 = 0, dns6 = 0, cancels = 0, trusted = true, dnsMode = "normal";
    let collectorMode = "normal";
    const wireQuestions = [];
    const text = "Controlled TLS fixture. Café.";
    server = https.createServer({ key, cert }, (request, response) => {
      observed.push({ host: request.headers.host, sni: request.socket.servername,
        cookie: request.headers.cookie, authorization: request.headers.authorization, path: request.url });
      response.setHeader("content-type", "text/plain; charset=utf-8");
      response.setHeader("set-cookie", "must-not-be-forwarded=1");
      response.setHeader("x-robots-tag", "noarchive");
      const path = request.url;
      if (["before.example.com", "after.example.com", "source.example.com", "final.example.com"].includes(request.headers.host)) {
        const fixture = request.headers.host === "before.example.com" ? demoFixtures.before : demoFixtures.after;
        const fixtureOrigin = `https://${request.headers.host}`;
        if (request.headers.host === "source.example.com" && path === "/") { response.writeHead(302, { location: "https://final.example.com/landing" }); response.end(); return; }
        if (path === "/" || path === "/landing") {
          if (collectorMode === "home-timeout") return;
          if (collectorMode === "unreachable") { response.destroy(); return; }
          if (["no-useful", "bad-home-slow-sitemap"].includes(collectorMode)) { response.setHeader("content-type", "application/json"); response.end("{}"); return; }
          response.setHeader("content-type", "text/html; charset=utf-8");
          response.end(collectorMode === "expensive-home" ? `<html><body>${"<".repeat(300000)}</body></html>` : fixture.html.replaceAll("https://flowledger.example", fixtureOrigin)); return;
        }
        if (path === "/robots.txt") {
          if (collectorMode === "scan-timeout") return;
          if (["optional-denied", "no-useful"].includes(collectorMode)) { response.writeHead(403); response.end("Forbidden"); return; }
          if (collectorMode === "missing") { response.writeHead(404); response.end("Not found"); return; }
          response.end(collectorMode === "declared" ? `User-agent: *\nAllow: /\nSitemap: https://foreign.example.com/list.xml\nSitemap: ${fixtureOrigin}/first.xml\nSitemap: ${fixtureOrigin}/second.xml\n` : fixture.robots.replaceAll("https://flowledger.example", fixtureOrigin)); return;
        }
        if (["/sitemap.xml", "/first.xml", "/second.xml"].includes(path)) {
          if (collectorMode === "bad-home-slow-sitemap") return;
          if (collectorMode === "unsafe-sitemap") { response.writeHead(302, { location: "https://127.0.0.1/" }); response.end(); return; }
          if (["optional-denied", "no-useful"].includes(collectorMode)) { response.writeHead(403); response.end("Forbidden"); return; }
          if (collectorMode === "missing") { response.writeHead(404); response.end("Not found"); return; }
          response.setHeader("content-type", "application/xml"); response.writeHead(fixture.sitemapStatus);
          response.end(collectorMode === "index" ? `<sitemapindex><sitemap><loc>${fixtureOrigin}/nested.xml</loc></sitemap></sitemapindex>` :
            collectorMode === "entity" ? '<!DOCTYPE urlset [<!ENTITY file SYSTEM "file:///private/never-read">]><urlset>&file;</urlset>' : fixture.sitemap.replaceAll("https://flowledger.example", fixtureOrigin)); return;
        }
        // A forbidden extra fetch remains visible in the request inventory.
        response.writeHead(500); response.end("Unexpected collector resource"); return;
      }
      if (path === "/hang") return;
      if (path === "/slow") {
        const timer = setInterval(() => response.write("a"), 20);
        response.on("close", () => clearInterval(timer));
        return;
      }
      if (path === "/truncated") {
        response.setHeader("content-length", "100"); response.write("short");
        const timer = setTimeout(() => response.destroy(), 10);
        response.on("close", () => clearTimeout(timer)); return;
      }
      if (path === "/headers") { response.setHeader("x-too-big", "x".repeat(18000)); response.end(text); return; }
      if (path === "/encoding") { response.setHeader("content-encoding", "gzip, br"); response.end("bad"); return; }
      if (path === "/bad-gzip") { response.setHeader("content-encoding", "gzip"); response.end("not gzip"); return; }
      if (path === "/large-length") { response.setHeader("content-length", String(mib + 1)); response.end("x"); return; }
      if (path === "/large-stream") { response.write(Buffer.alloc(mib, 97)); response.end("x"); return; }
      if (path === "/exact") { response.end(Buffer.alloc(mib, 97)); return; }
      if (path === "/large-gzip") { response.setHeader("content-encoding", "gzip"); response.end(gzipSync(Buffer.alloc(mib + 1, 97))); return; }
      if (path === "/gzip" || path === "/deflate" || path === "/br") {
        const kind = path.slice(1); response.setHeader("content-encoding", kind);
        response.end(({ gzip: gzipSync, deflate: deflateSync, br: brotliCompressSync })[kind](text)); return;
      }
      const locations = {
        "/private": "https://127.0.0.1/", "/mixed": "https://mixed.example.com/",
        "/dns-private": "https://private.example.com/", "/http": "http://audit.example.com/",
        "/credentials": "https://secret:password@audit.example.com/", "/loop": "/loop",
        "/different": "https://other.example.com/ok",
      };
      const redirects = path.match(/^\/redirect\/(\d+)$/);
      const location = locations[path] ?? (redirects && Number(redirects[1]) > 0 ? `/redirect/${Number(redirects[1]) - 1}` : null);
      if (location) { response.writeHead(302, { location }); response.end("ignored redirect body"); return; }
      response.end(text);
    });
    server.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
    const port = await listen(server);
    proxy = net.createServer(socket => { proxyCalls++; socket.destroy(); });
    const proxyPort = await listen(proxy);
    dnsServer = dgram.createSocket("udp4");
    dnsServer.on("message", (packet, peer) => {
      let end = 12;
      while (end < packet.length && packet[end]) end += packet[end] + 1;
      if (end + 5 > packet.length) return;
      const type = packet.readUInt16BE(end + 1), question = packet.subarray(12, end + 5);
      wireQuestions.push(type);
      if (dnsMode === "wire-hang") return;
      if (type !== 1 && type !== 28) return;
      const address = type === 1 ? Buffer.from([93, 184, 216, 34]) :
        Buffer.from(dnsMode === "wire-private" ? "fc000000000000000000000000000001" : "26064700470000000000000000001111", "hex");
      const header = Buffer.alloc(12), answer = Buffer.alloc(12);
      packet.copy(header, 0, 0, 2); header.writeUInt16BE(0x8180, 2);
      header.writeUInt16BE(1, 4); header.writeUInt16BE(1, 6);
      answer.writeUInt16BE(0xc00c, 0); answer.writeUInt16BE(type, 2);
      answer.writeUInt16BE(1, 4); answer.writeUInt32BE(30, 6); answer.writeUInt16BE(address.length, 10);
      dnsServer.send(Buffer.concat([header, question, answer, address]), peer.port, peer.address);
    });
    await new Promise((resolve, reject) => { dnsServer.once("error", reject); dnsServer.bind(0, "127.0.0.1", resolve); });
    const dnsAddress = `127.0.0.1:${dnsServer.address().port}`;
    for (const name of ["HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"]) process.env[name] = `http://127.0.0.1:${proxyPort}`;
    process.env.NODE_USE_ENV_PROXY = "1";

    // Test-only DNS routing: controlled values or a real disposable UDP DNS
    // server. No external resolver is contacted; address policy is unchanged.
    const realResolve4 = Resolver.prototype.resolve4, realResolve6 = Resolver.prototype.resolve6;
    const routedResolvers = new WeakSet();
    const routeResolver = resolver => {
      if (!routedResolvers.has(resolver)) { resolver.setServers([dnsAddress]); routedResolvers.add(resolver); }
    };
    t.mock.method(Resolver.prototype, "resolve4", async function(host) {
      dns4++;
      if (dnsMode.startsWith("wire")) { routeResolver(this); return realResolve4.call(this, host); }
      if (dnsMode === "hang") return new Promise(() => {});
      if (dnsMode === "rebound" || host === "private.example.com") return ["127.0.0.1"];
      if (dnsMode === "change-after-answer") dnsMode = "rebound";
      return [publicIP];
    });
    t.mock.method(Resolver.prototype, "resolve6", async function(host) {
      dns6++;
      if (dnsMode.startsWith("wire")) { routeResolver(this); return realResolve6.call(this, host); }
      if (dnsMode === "hang") return new Promise(() => {});
      if (dnsMode === "family-failure") throw Object.assign(new Error("sensitive DNS detail"), { code: "ESERVFAIL" });
      if (host === "mixed.example.com") return ["fc00::1"];
      throw Object.assign(new Error("No AAAA"), { code: "ENODATA" });
    });
    const realCancel = Resolver.prototype.cancel;
    t.mock.method(Resolver.prototype, "cancel", function() { cancels++; return realCancel.call(this); });
    const realRequest = https.request;
    t.mock.method(https, "request", (options, callback) => {
      agents.push(options.agent);
      // Only port, per-request trust and final checked-IP -> loopback mapping
      // differ from production. Keep real HTTPS, TLS verification, Host/SNI,
      // original pinned lookup and original fresh agent. Fail closed if any
      // unchecked address reaches this harness; never contact publicIP.
      const lookup = (hostname, flags, done) => options.lookup(hostname, flags, (error, address, family) => {
        if (error) return done(error);
        lookups.push({ address, family });
        if (address !== publicIP || family !== 4) return done(new Error("Unexpected test destination"));
        done(null, "127.0.0.1", 4);
      });
      return realRequest({ ...options, port, ca: trusted ? cert : undefined, lookup }, callback);
    });
    const fetch = async (path, config = {}) => {
      const transport = createScanTransport(config);
      try { return await transport.fetch(path.startsWith("https:") ? path : origin + path); }
      finally { transport.dispose(); }
    };
    t.afterEach(() => { dnsMode = "normal"; trusted = true; collectorMode = "normal"; });

    await t.test("real TLS preserves hostname verification, pins once and ignores ambient proxies", async () => {
      dnsMode = "change-after-answer";
      const before = { dns4, dns6, lookups: lookups.length };
      const result = await fetch("/ok");
      assert.equal(result.text, text); assert.equal(result.bytes, Buffer.byteLength(text));
      assert.equal(result.status, 200); assert.equal(result.headers.xRobotsTag, "noarchive");
      assert.deepEqual(Object.keys(result.headers).sort(), ["contentType", "xRobotsTag"]);
      assert.equal(dns4 - before.dns4, 1); assert.equal(dns6 - before.dns6, 1);
      assert.deepEqual(lookups.slice(before.lookups), [{ address: publicIP, family: 4 }]);
      assert.equal(observed.at(-1).host, "audit.example.com"); assert.equal(observed.at(-1).sni, "audit.example.com");
      assert.equal(proxyCalls, 0);
      dnsMode = "normal";
    });
    await t.test("untrusted chains and mismatched certificate names fail without HTTP delivery", async () => {
      const count = observed.length;
      trusted = false;
      await assert.rejects(fetch("/ok"), errorCode("AUDIT_FETCH_UNAVAILABLE"));
      trusted = true;
      await assert.rejects(fetch("https://wrong.example.net/ok"), errorCode("AUDIT_FETCH_UNAVAILABLE"));
      assert.equal(observed.length, count);
    });
    await t.test("redirects are re-resolved, bounded and cannot carry cookies or credentials", async () => {
      const first = dns4;
      assert.equal((await fetch("/redirect/3")).text, text);
      assert.equal(dns4 - first, 4);
      await assert.rejects(fetch("/redirect/4"), errorCode("AUDIT_REDIRECT_LIMIT"));
      for (const path of ["/private", "/mixed", "/dns-private", "/http", "/credentials"])
        await assert.rejects(fetch(path), { name: "DestinationPolicyError" });
      const other = await fetch("/different");
      assert.equal(other.url, "https://other.example.com/ok");
      assert.equal(observed.at(-1).host, "other.example.com");
      for (const entry of observed) { assert.equal(entry.cookie, undefined); assert.equal(entry.authorization, undefined); }
      assert.equal(proxyCalls, 0);
    });
    await t.test("a DNS-family failure refuses the whole hop, and DNS cancellation owns cleanup", async () => {
      const count = observed.length;
      dnsMode = "family-failure";
      await assert.rejects(fetch("/ok"), errorCode("AUDIT_DNS_UNAVAILABLE"));
      assert.equal(observed.length, count);
      dnsMode = "hang";
      const before = cancels;
      await assert.rejects(fetch("/ok", { requestMs: 40 }), errorCode("AUDIT_REQUEST_TIMEOUT"));
      assert.ok(cancels > before);
      const abort = new AbortController();
      const pending = fetch("/ok", { signal: abort.signal }); abort.abort();
      await assert.rejects(pending, errorCode("AUDIT_CANCELLED"));
      dnsMode = "normal";
    });
    await t.test("real A/AAAA DNS packets feed the checked TLS path and cancellation stops unanswered queries", async () => {
      dnsMode = "wire";
      const start = wireQuestions.length;
      assert.equal((await fetch("/ok")).text, text);
      assert.deepEqual(wireQuestions.slice(start).sort((a, b) => a - b), [1, 28]);
      dnsMode = "wire-private";
      const delivered = observed.length;
      await assert.rejects(fetch("/ok"), { name: "DestinationPolicyError" });
      assert.equal(observed.length, delivered);
      dnsMode = "wire-hang";
      await assert.rejects(fetch("/ok", { requestMs: 60 }), errorCode("AUDIT_REQUEST_TIMEOUT"));
      dnsMode = "normal";
    });
    await t.test("gzip, deflate and Brotli decode with bounded output and honest byte counts", async () => {
      for (const path of ["/gzip", "/deflate", "/br"]) {
        const result = await fetch(path); assert.equal(result.text, text); assert.equal(result.bytes, Buffer.byteLength(text));
      }
      for (const path of ["/large-length", "/large-stream", "/large-gzip"])
        await assert.rejects(fetch(path), errorCode("AUDIT_RESOURCE_LIMIT"));
      await assert.rejects(fetch("/encoding"), errorCode("AUDIT_ENCODING_UNSUPPORTED"));
      for (const path of ["/bad-gzip", "/truncated", "/headers"])
        await assert.rejects(fetch(path), errorCode("AUDIT_FETCH_UNAVAILABLE"));
    });
    await t.test("absolute request and scan clocks stop silent or continually streaming peers", async () => {
      for (const path of ["/hang", "/slow"]) {
        const start = performance.now();
        await assert.rejects(fetch(path, { requestMs: 100 }), errorCode("AUDIT_REQUEST_TIMEOUT"));
        assert.ok(performance.now() - start < 1000);
      }
      await assert.rejects(fetch("/hang", { scanMs: 100 }), errorCode("AUDIT_SCAN_TIMEOUT"));
      const abort = new AbortController(), transport = createScanTransport({ signal: abort.signal });
      const pending = transport.fetch(origin + "/hang");
      const timer = setTimeout(() => abort.abort(), 60);
      try { await assert.rejects(pending, errorCode("AUDIT_CANCELLED")); }
      finally { clearTimeout(timer); transport.dispose(); }
    });
    await t.test("three-resource and aggregate decoded-byte budgets are enforced across fetches", async () => {
      const scan = createScanTransport();
      try {
        for (let i = 0; i < 3; i++) assert.equal((await scan.fetch(origin + "/exact")).bytes, mib);
        assert.deepEqual(scan.usage, { resources: 3, requests: 3, decodedBytes: 3 * mib });
        await assert.rejects(scan.fetch(origin + "/ok"), errorCode("AUDIT_TRANSPORT_STATE"));
      } finally { scan.dispose(); }
      const limited = createScanTransport();
      try {
        await limited.fetch(origin + "/exact"); await limited.fetch(origin + "/exact");
        await assert.rejects(limited.fetch(origin + "/large-gzip"), errorCode("AUDIT_SCAN_LIMIT"));
      } finally { limited.dispose(); }
    });
    await t.test("busy/disposed states and configuration cannot expand the resource or time budgets", async () => {
      for (const config of [{ scanMs: 20001 }, { requestMs: 5001 }, { scanMs: 0 }, { requestMs: NaN },
        null, [], { signal: {} }, { allowPrivate: true }, { ca: cert }, { port }, { lookup: () => {} }, { proxyEnv: {} }])
        assert.throws(() => createScanTransport(config), errorCode("AUDIT_TRANSPORT_STATE"));
      const scan = createScanTransport();
      const pending = scan.fetch(origin + "/hang");
      await assert.rejects(scan.fetch(origin + "/ok"), errorCode("AUDIT_TRANSPORT_STATE"));
      scan.dispose(); await assert.rejects(pending, errorCode("AUDIT_CANCELLED"));
      await assert.rejects(scan.fetch(origin + "/ok"), errorCode("AUDIT_TRANSPORT_STATE"));
      assert.equal(new Set(agents).size, agents.length);
    });
    await t.test("complete before/after collection computes 1/11 versus 11/11 with only three resources", async () => {
      const start = observed.length;
      for (const [variant, passes] of [["before", 1], ["after", 11]]) {
        const report = await collectWebsite(`https://${variant}.example.com/`);
        assert.equal(report.status, "complete"); assert.equal(report.findings.length, 11);
        assert.equal(report.findings.filter(item => item.status === "pass").length, passes);
        assert.equal(report.sources.length, 3); assert.equal(report.usage.resources, 3);
        assert.deepEqual(report.sources.map(source => source.httpStatus), [200, 200, variant === "before" ? 404 : 200]);
        assert.ok(report.sources.every(source => source.observedAt && source.url));
        assert.ok(!JSON.stringify(report).includes("invoice approval"));
        assert.ok(report.limitations.some(item => item.includes("no JavaScript execution")));
      }
      assert.deepEqual(observed.slice(start).map(item => item.path), ["/", "/robots.txt", "/sitemap.xml", "/", "/robots.txt", "/sitemap.xml"]);
    });
    await t.test("collector follows the final homepage origin and only the first eligible sitemap", async () => {
      const start = observed.length;
      collectorMode = "declared";
      const report = await collectWebsite("https://source.example.com/");
      assert.equal(report.finalUrl, "https://final.example.com/landing");
      assert.deepEqual(report.sources[0].redirects, [{ from: "https://source.example.com/", to: "https://final.example.com/landing", httpStatus: 302 }]);
      assert.equal(report.sources[1].requestedUrl, "https://final.example.com/robots.txt");
      assert.equal(report.sources[2].requestedUrl, "https://final.example.com/first.xml");
      assert.ok(report.limitations.some(item => item.includes("off-origin")));
      assert.deepEqual(observed.slice(start).map(item => item.path), ["/", "/landing", "/robots.txt", "/first.xml"]);
    });
    await t.test("optional failures remain unknown; 404 evidence does not imply indexing failure", async () => {
      collectorMode = "optional-denied";
      const partial = await collectWebsite("https://after.example.com/");
      assert.equal(partial.status, "partial");
      assert.equal(partial.findings.filter(item => item.status === "unknown").length, 3);
      assert.deepEqual(partial.sources.map(source => source.httpStatus), [200, 403, 403]);
      collectorMode = "missing";
      const missing = await collectWebsite("https://after.example.com/");
      assert.equal(missing.status, "complete");
      assert.equal(missing.findings.find(item => item.id === "indexing").status, "pass");
      assert.equal(missing.findings.find(item => item.id === "sitemap").status, "review");
    });
    await t.test("sitemap indexes are not traversed, and entity declarations are never resolved", async () => {
      const start = observed.length;
      collectorMode = "index";
      assert.equal((await collectWebsite("https://after.example.com/")).findings.find(item => item.id === "sitemap").status, "pass");
      collectorMode = "entity";
      assert.equal((await collectWebsite("https://after.example.com/")).findings.find(item => item.id === "sitemap").status, "unknown");
      assert.equal(observed.length - start, 6);
      assert.ok(!observed.slice(start).some(item => item.path === "/nested.xml"));
    });
    await t.test("no-useful-evidence and unsafe targets refuse success; caller cancellation is not a partial success", async () => {
      collectorMode = "no-useful";
      await assert.rejects(collectWebsite("https://after.example.com/"), { code: "AUDIT_UNAVAILABLE" });
      collectorMode = "unreachable";
      const start = observed.length;
      await assert.rejects(collectWebsite("https://after.example.com/"), { code: "AUDIT_UNAVAILABLE" });
      assert.equal(observed.length - start, 1);
      collectorMode = "home-timeout";
      await assert.rejects(collectWebsite("https://after.example.com/", { requestMs: 100 }), { code: "AUDIT_TIMEOUT" });
      collectorMode = "unsafe-sitemap";
      await assert.rejects(collectWebsite("https://after.example.com/"), { name: "DestinationPolicyError" });
      const abort = new AbortController(); abort.abort();
      await assert.rejects(collectWebsite("https://after.example.com/", { signal: abort.signal }), { code: "AUDIT_CANCELLED" });
      for (const input of ["https://after.example.com/path", "https://after.example.com/?query=x"])
        await assert.rejects(collectWebsite(input), { name: "DestinationPolicyError" });
      await assert.rejects(collectWebsite("https://after.example.com/", { allowPrivate: true }), { code: "AUDIT_UNAVAILABLE" });
    });
    await t.test("overall deadline preserves completed homepage checks; expensive parsing can leave a useful partial report", async () => {
      collectorMode = "scan-timeout";
      const partial = await collectWebsite("https://after.example.com/", { scanMs: 1200 });
      assert.equal(partial.status, "partial");
      assert.equal(partial.findings.filter(item => item.status === "pass").length, 8);
      assert.equal(partial.sources[1].outcome, "unavailable");
      collectorMode = "bad-home-slow-sitemap";
      const robotsOnly = await collectWebsite("https://after.example.com/", { scanMs: 1200 });
      assert.equal(robotsOnly.status, "partial");
      assert.equal(robotsOnly.findings.filter(item => item.status === "pass").length, 2);
      assert.equal(robotsOnly.findings.find(item => item.id === "googlebot").status, "pass");
      collectorMode = "expensive-home";
      const isolated = await collectWebsite("https://after.example.com/", { parseMs: 400 });
      assert.equal(isolated.status, "partial");
      assert.equal(isolated.findings.filter(item => item.status === "unknown").length, 8);
      assert.equal(isolated.findings.filter(item => item.status === "pass").length, 3);
    });
    await t.test("signed service execution reaches the real controlled collector once and returns bounded provenance", async () => {
      const store = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory, "admission.sqlite") });
      const key = randomBytes(32), keyId = "controlled-local", nonce = randomBytes(16).toString("hex"), issuedAt = Date.now();
      const requestId = randomBytes(16).toString("hex");
      const body = JSON.stringify({ version: "audit-execution-v1", requestId, websiteUrl: "https://after.example.com/", expiresAt: issuedAt + 20000 });
      const request = new Request("https://executor.example.com" + executionPath, { method: "POST", body,
        headers: { "content-type": "application/json", "x-citemotive-key-id": keyId, "x-citemotive-nonce": nonce,
          "x-citemotive-issued-at": String(issuedAt), "x-citemotive-signature": executionSignature({ body, keyId, nonce, issuedAt, key }) } });
      const retry = request.clone(), start = observed.length;
      const context = { environment: "isolated-local", keyRing: new Map([[keyId, key]]), store };
      try {
        const response = await handleExecution(request, context), result = await response.json();
        assert.equal(response.status, 200); assert.equal(result.requestId, requestId);
        assert.equal(result.data.findings.filter(item => item.status === "pass").length, 11);
        assert.deepEqual(result.data.sources.map(source => source.httpStatus), [200, 200, 200]);
        assert.equal((await handleExecution(retry, context)).status, 409);
        assert.deepEqual(observed.slice(start).map(item => item.path), ["/", "/robots.txt", "/sitemap.xml"]);
      } finally { store.close(); }
    });
    await t.test("portable client crosses local HTTP to the actual controlled collector without replaying work", async () => {
      const store = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory, "http-admission.sqlite") });
      const key = randomBytes(32), keyId = "local-client";
      const service = await startLocalExecutionServer({ context: { environment: "isolated-local", keyRing: new Map([[keyId, key]]), store } });
      const client = createAuditExecutionClient({ environment: "isolated-local", endpoint: service.endpoint, keyId, key });
      try {
        const attempt = client.prepare("https://after.example.com/"), start = observed.length;
        const report = await client.execute(attempt);
        assert.equal(report.findings.filter(item => item.status === "pass").length, 11);
        await assert.rejects(client.execute(attempt), { code: "EXECUTION_REPLAYED", dispatchState: "uncertain" });
        assert.deepEqual(observed.slice(start).map(item => item.path), ["/", "/robots.txt", "/sitemap.xml"]);
      } finally { await service.close(); store.close(); }
    });
    // Let socket close notifications settle; this is bounded, test-only cleanup.
    for (let i = 0; i < 50 && sockets.size; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(sockets.size, 0, "all client sockets close after success, failure and cancellation");
    await t.test("controlled collection creates saved before/after audits and links an inquiry without replay scans", async () => {
      const runtime = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('synthetic')}}", compatibilityDate: "2026-05-01", d1Databases: { DB: "controlled-creation" }, d1Persist: join(directory,"app-d1") });
      const db = await runtime.getD1Database("DB"), signingKey = randomBytes(32), keyId = "controlled-app";
      const store = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory,"app-admission.sqlite") });
      const service = await startLocalExecutionServer({ context: { environment: "isolated-local", keyRing: new Map([[keyId,signingKey]]), store } });
      const client = createAuditExecutionClient({ environment: "isolated-local", endpoint: service.endpoint, keyId, key: signingKey });
      try {
        const journal = JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
        for (const entry of journal.entries) {
          const sql = await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");
          for (const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean)) await db.prepare(statement).run();
        }
        await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)")
          .bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),Date.now()-1).run();
        const appOrigin = "https://citemotive.example", secret = "synthetic-controlled-app-secret-not-production", start = observed.length;
        for (const [variant,passes] of [["before",1],["after",11],["source",11]]) {
          const websiteUrl = `https://${variant}.example.com/`, requestKey = opaqueId();
          const request = () => new Request(appOrigin+"/api/v1/audits",{method:"POST",headers:{origin:appOrigin,"content-type":"application/json","idempotency-key":requestKey},body:JSON.stringify({websiteUrl})});
          const c = {environment:"isolated-local",db,origin:appOrigin,networkIdentity:opaqueId(),secret,executionClient:client};
          const response = await handleAuditCreation(request(),c), body = await response.json();
          assert.equal(response.status,201,JSON.stringify(body));
          assert.equal(body.data.findings.filter(f=>f.result==="pass").length,passes);
          assert.deepEqual(await readPublicAudit(db,body.data.id,Date.now()),body.data);
          const targetCount = observed.length;
          const replay = await handleAuditCreation(request(),c); assert.equal(replay.status,201);
          assert.deepEqual(await replay.json(),body); assert.equal(observed.length,targetCount);
          assert.equal(body.data.findings.find(f=>f.code==="sitemap").evidence.httpStatus,variant==="before"?404:200);
          if(variant==="source") {
            assert.equal(body.data.findings.find(f=>f.code==="title").evidence.url,"https://final.example.com/landing");
            assert.equal(body.data.findings.find(f=>f.code==="googlebot").evidence.url,"https://final.example.com/robots.txt");
          }
          const inquiry = await handleInquiry(new Request(appOrigin+"/api/v1/inquiries",{method:"POST",headers:{origin:appOrigin,"content-type":"application/json","idempotency-key":opaqueId()},
            body:JSON.stringify({name:"Synthetic buyer",email:"synthetic@example.com",websiteUrl,challenge:"Controlled integration test only",auditId:body.data.id,consent:{accepted:true,textVersion:inquiryConsent.version}})}),c);
          const receipt = await inquiry.json(); assert.equal(inquiry.status,201,JSON.stringify(receipt));
          const association = await db.prepare("SELECT id,audit_id FROM cm_inquiries WHERE receipt_id=?").bind(receipt.data.receiptId).first();
          assert.equal(association.audit_id,body.data.id); assert.equal(observed.length,targetCount);
          const selectable = await reportableAudit(db,{inquiry_id:association.id,website_origin:websiteUrl},Date.now());
          assert.equal(selectable.id,body.data.id);assert.equal(selectable.findings.length,11);
          assert.ok(selectable.findings.every(f=>f.evidence.includes("not a measure of reach")));
        }
        assert.deepEqual(observed.slice(start).map(item=>item.path),["/","/robots.txt","/sitemap.xml","/","/robots.txt","/sitemap.xml","/","/landing","/robots.txt","/sitemap.xml"]);
        assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_public_audits").first()).n,3);
        assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_activity_events WHERE action='audit_created'").first()).n,3);
      } finally { await service.close(); store.close(); await runtime.dispose(); }
    });
    for (let i = 0; i < 50 && sockets.size; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(sockets.size, 0, "controlled creation closes all target sockets");
    assert.equal(proxyCalls, 0);
  } finally {
    t.mock.restoreAll();
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    for (const socket of sockets) socket.destroy();
    if (server?.listening) await close(server);
    if (proxy?.listening) await close(proxy);
    if (dnsServer) await new Promise(resolve => dnsServer.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
