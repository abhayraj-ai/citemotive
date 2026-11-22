import { errorResponse,opaqueId } from "@/lib/server/http";
import { handleOperator } from "@/lib/server/operator-api";
import { operatorRuntime } from "@/lib/server/operator-runtime";

async function handler(request:Request,{params}:{params:Promise<{path:string[]}>}){
  // No development bypass: tests inject identity directly into the service.
  // Runtime flags may be set only after dispatcher trust/bypass tests pass.
  try{return await handleOperator(request,(await params).path,await operatorRuntime());}
  catch(error){return errorResponse(error,opaqueId());}
}
export const GET=handler;
export const POST=handler;
export const PATCH=handler;
export const PUT=handler;
export const DELETE=handler;
