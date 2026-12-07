import type { NextConfig } from "next";

// On Vercel, alias the Cloudflare-only runtime module to an empty stand-in so
// the site builds as a demo-only deployment. Cloudflare builds are unaffected.
const onVercel = !!process.env.VERCEL;

const nextConfig: NextConfig = onVercel
  ? { turbopack: { resolveAlias: { "cloudflare:workers": "./lib/vercel/cloudflare-workers-shim.ts" } } }
  : {};

export default nextConfig;
