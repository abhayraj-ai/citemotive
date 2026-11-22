import { demoFixtures, demoVersion, demoOrigin } from "@/lib/demo-fixtures";
export async function GET(_request: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  if (variant !== "before" && variant !== "after") return Response.json({ error: "Example not found" }, { status: 404 });
  return Response.json({ fixtureVersion: demoVersion, synthetic: true, networkRequests: 0, aiQueries: 0, website: demoOrigin, variant, ...demoFixtures[variant], limitation: "Technical fixture checks only. No observed customer or AI visibility outcomes." }, { headers: { "Content-Disposition": `attachment; filename="citemotive-${variant}-source.json"`, "X-Content-Type-Options": "nosniff" } });
}
