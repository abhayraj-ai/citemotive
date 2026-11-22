import { ApiError, errorResponse, opaqueId } from "@/lib/server/http";

export async function POST() {
  return errorResponse(new ApiError(410,"ENDPOINT_RETIRED","Use the versioned inquiry endpoint. No details have been saved here."),opaqueId());
}
