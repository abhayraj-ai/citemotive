import { NextResponse,type NextRequest } from "next/server";
export function proxy(request:NextRequest){
  const path=request.nextUrl.pathname;
  if(path.startsWith("/audits/")||path.startsWith("/api/v1/audits/")){
    const response=NextResponse.next();response.headers.set("cache-control","no-store");response.headers.set("referrer-policy","no-referrer");response.headers.set("x-robots-tag","noindex, nofollow");response.headers.set("x-content-type-options","nosniff");return response;
  }
  if(!path.startsWith("/reports/")&&!path.startsWith("/api/v1/shared-reports/"))return NextResponse.next();
  const nonce=crypto.randomUUID().replaceAll("-","");
  const csp=`default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  const headers=new Headers(request.headers);headers.set("content-security-policy",csp);
  const response=NextResponse.next({request:{headers}});
  response.headers.set("content-security-policy",csp);response.headers.set("cache-control","no-store");response.headers.set("referrer-policy","no-referrer");response.headers.set("x-content-type-options","nosniff");response.headers.set("x-frame-options","DENY");response.headers.set("x-robots-tag","noindex, nofollow");
  return response;
}
export const config={matcher:["/reports/:path*","/api/v1/shared-reports/:path*","/audits/:path*","/api/v1/audits/:path*"]};
