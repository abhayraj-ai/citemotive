import { ApiError, errorResponse, opaqueId } from "@/lib/server/http";

export async function POST() {
  return errorResponse(new ApiError(503,"AUDIT_UNAVAILABLE","Live website scans are not open while connection safety is being verified. The synthetic demo remains available."),opaqueId());
}
