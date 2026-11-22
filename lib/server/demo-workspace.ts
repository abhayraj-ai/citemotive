import { handleOperator } from "./operator-api.ts";
import { handleSharedReport } from "./shared-reports.ts";
import { ApiError, errorResponse, opaqueId } from "./http.ts";
import type { Database } from "./operator-auth.ts";

// Only the opt-in loopback Vite plugin imports these adapters. Production route
// modules never import them, and no real database or identity is used here.
export const demoOperatorIdentity = { issuer: "local-fictional-demo", subject: "operator" };
type DemoContext = { environment: "isolated-synthetic"; db: Database; origin: string; secret: string };
function requireLocalDemo(request: Request, context: DemoContext) {
  if (context.environment !== "isolated-synthetic" || context.origin !== "http://127.0.0.1:5174" || new URL(request.url).origin !== context.origin)
    throw new ApiError(503, "DEMO_UNAVAILABLE", "This fictional workspace is available in the dedicated local preview only.");
}
function marked(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("x-citemotive-demo", "isolated-synthetic");
  headers.set("cache-control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
export async function handleDemoWorkspace(request: Request, path: string[], context: DemoContext) {
  try {
    requireLocalDemo(request, context);
    return marked(await handleOperator(request, path, { ...context, identity: demoOperatorIdentity, reportSharingReady: true }));
  } catch (error) { return errorResponse(error, opaqueId()); }
}
export async function handleDemoReport(request: Request, path: string[], context: DemoContext) {
  try {
    requireLocalDemo(request, context);
    // Keep the existing API path so Secure, report-scoped session cookies and
    // the real customer component exercise their unchanged access contract.
    return marked(await handleSharedReport(request, path, { ...context, networkIdentity: "local-fictional-demo-reader" }));
  } catch (error) { return errorResponse(error, opaqueId()); }
}
