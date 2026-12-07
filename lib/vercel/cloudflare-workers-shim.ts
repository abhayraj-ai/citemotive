// Used only for Vercel builds (see next.config.ts). Vercel has no Cloudflare
// bindings, so `env` is empty: routes that need the D1 database fail closed
// with their existing "unavailable" responses, and static pages still render.
export const env: Record<string, undefined> = {};
