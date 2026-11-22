import http from "node:http";
import { Readable } from "node:stream";
import { handleExecution, executionPath } from "./execution-service.mjs";

// Localhost-only prototype, not the future hosted TLS ingress adapter.
export async function startLocalExecutionServer({ context, port = 0, maxConnections = 8 } = {}) {
  if (context?.environment !== "isolated-local" || !Number.isInteger(port) || port < 0 || port > 65535 ||
      !Number.isInteger(maxConnections) || maxConnections < 1 || maxConnections > 8) throw new Error("Local audit service configuration refused.");
  const sockets = new Set(), controllers = new Set(), jobs = new Set();
  let closing = false;
  const error = (response, status, code) => {
    const body = JSON.stringify({ error: { code, message: "Audit execution could not be completed." } });
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", connection: "close", "content-length": Buffer.byteLength(body) });
    response.end(body);
  };
  const server = http.createServer({ maxHeaderSize: 8192, headersTimeout: 2000, requestTimeout: 3000,
    connectionsCheckingInterval: 100, keepAliveTimeout: 1000, insecureHTTPParser: false }, (incoming, outgoing) => {
    const controller = new AbortController(); controllers.add(controller);
    const abort = () => controller.abort();
    incoming.once("aborted", abort);
    outgoing.once("close", () => { if (!outgoing.writableFinished) abort(); });
    const job = (async () => {
      try {
        const address = server.address(), authority = `127.0.0.1:${address.port}`;
        const names = incoming.rawHeaders.filter((_, index) => index % 2 === 0).map(name => name.toLowerCase());
        if (closing || incoming.headers.host !== authority || new Set(names).size !== names.length || names.length > 32) {
          error(outgoing, 400, "EXECUTION_INPUT"); return;
        }
        if (incoming.url !== executionPath) { error(outgoing, 404, "EXECUTION_NOT_FOUND"); return; }
        if (incoming.method !== "POST") { error(outgoing, 405, "EXECUTION_METHOD"); return; }
        const headers = new Headers();
        for (let i = 0; i < incoming.rawHeaders.length; i += 2) headers.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        const request = new Request(`http://${authority}${executionPath}`, { method: "POST", headers,
          body: Readable.toWeb(incoming), duplex: "half", signal: controller.signal });
        const result = await handleExecution(request, context);
        if (controller.signal.aborted || outgoing.destroyed) return;
        const body = Buffer.from(await result.arrayBuffer());
        if (body.length > 65536) { error(outgoing, 503, "EXECUTION_UNAVAILABLE"); return; }
        outgoing.writeHead(result.status, { ...Object.fromEntries(result.headers), connection: "close", "content-length": body.length });
        outgoing.end(body);
      } catch {
        if (!outgoing.destroyed && !outgoing.headersSent) error(outgoing, 503, "EXECUTION_UNAVAILABLE");
        else outgoing.destroy();
      } finally { controllers.delete(controller); incoming.removeListener("aborted", abort); }
    })();
    jobs.add(job); void job.finally(() => jobs.delete(job));
  });
  server.maxHeadersCount = 33;
  server.maxRequestsPerSocket = 1;
  server.on("connection", socket => {
    if (closing || sockets.size >= maxConnections) { socket.destroy(); return; }
    sockets.add(socket);
    const timer = setTimeout(() => socket.destroy(), 25000);
    socket.on("close", () => { clearTimeout(timer); sockets.delete(socket); });
  });
  const rejectSocket = socket => socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  server.on("clientError", (_error, socket) => { if (socket.writable) rejectSocket(socket); else socket.destroy(); });
  server.on("upgrade", (_request, socket) => rejectSocket(socket));
  server.on("connect", (_request, socket) => rejectSocket(socket));
  server.on("checkContinue", (_request, response) => error(response, 417, "EXECUTION_INPUT"));
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  const endpoint = `http://127.0.0.1:${server.address().port}${executionPath}`;
  return Object.freeze({
    endpoint,
    get activeConnections() { return sockets.size; },
    async close() {
      closing = true;
      for (const controller of controllers) controller.abort();
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
      await Promise.allSettled([...jobs]);
    },
  });
}
