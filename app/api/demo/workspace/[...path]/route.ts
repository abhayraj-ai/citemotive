// The local Vite plugin owns the fictional workspace. It is never activated by
// a Worker environment flag, caller-supplied identity, or hosted route.
function unavailable() {
  return Response.json({ error: { code: "DEMO_UNAVAILABLE", message: "Use the dedicated local fictional demo." } }, { status: 503, headers: { "cache-control": "no-store" } });
}
export const GET = unavailable;
export const POST = unavailable;
export const PATCH = unavailable;
export const PUT = unavailable;
export const DELETE = unavailable;
