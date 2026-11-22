// The real demo adapter is local-development middleware only. No database or
// simulation endpoint is activated in the production Worker by this route.
function unavailable(){return Response.json({error:{code:"DEMO_UNAVAILABLE",message:"The saved-workflow demo runs only in the dedicated local preview. The source comparison remains available."}},{status:503,headers:{"cache-control":"no-store"}});}
export const GET=unavailable;
export const POST=unavailable;
