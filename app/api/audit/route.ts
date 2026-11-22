import { apiResponse, opaqueId } from "@/lib/server/http";

// Retired exploratory endpoint. Do not invoke the DNS-preflight-only fetcher.
export async function POST() {
  return apiResponse({error:"Live website audits are not open yet. Explore the synthetic demo instead.",requestId:opaqueId()},503);
}
