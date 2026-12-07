// Agent Shelf readiness analysis: pure, deterministic functions over text that
// has already been collected. No network, DOM, eval or XML entity processing.
// The collector (services/audit-executor/collect-store.mjs) runs these inside a
// terminable worker; the demo runs them directly over fictional fixtures.
import { attrs, robotPermission, stripHtml } from "../audit-core.ts";

export const checkVersion = "agent-shelf-readiness-v1";

export type AgentRole = "search" | "user-fetch" | "training";
export type Status = "pass" | "review" | "unknown" | "info";

// Reviewed 2026-12-06 against the operators' published crawler documentation.
// Search crawlers decide whether a store can appear in AI search answers.
// User fetchers act when a person asks; OpenAI and Perplexity say robots.txt
// may not apply to them. Training crawlers do not affect answers today, so
// blocking them is a business choice, never a finding.
export const AI_AGENTS: readonly { agent: string; operator: string; role: AgentRole }[] = [
  { agent: "OAI-SearchBot", operator: "OpenAI", role: "search" },
  { agent: "Claude-SearchBot", operator: "Anthropic", role: "search" },
  { agent: "PerplexityBot", operator: "Perplexity", role: "search" },
  { agent: "Googlebot", operator: "Google", role: "search" },
  // Google documents that Gemini's Google Search grounding does not use pages
  // that disallow Google-Extended, so it affects AI answers, not only training.
  { agent: "Google-Extended", operator: "Google", role: "search" },
  { agent: "ChatGPT-User", operator: "OpenAI", role: "user-fetch" },
  { agent: "Claude-User", operator: "Anthropic", role: "user-fetch" },
  { agent: "Perplexity-User", operator: "Perplexity", role: "user-fetch" },
  { agent: "GPTBot", operator: "OpenAI", role: "training" },
  { agent: "ClaudeBot", operator: "Anthropic", role: "training" },
];

export type TextResource = { status: number | null; text: string };

export type AgentAccess = {
  agent: string; operator: string; role: AgentRole;
  status: Status; allowed: boolean | null; evidence: string;
};

export function analyzeAgentAccess(robots: TextResource, productPath: string): AgentAccess[] {
  const missing = robots.status === 404;
  const unreadable = !missing && (robots.status === null || robots.status < 200 || robots.status >= 300 || /^\s*</.test(robots.text));
  return AI_AGENTS.map(({ agent, operator, role }) => {
    if (unreadable) {
      return { agent, operator, role, status: role === "search" ? "unknown" : "info", allowed: null,
        evidence: `robots.txt could not be read (HTTP ${robots.status ?? "unavailable"}), so crawler rules are unknown.` };
    }
    const allowed = missing || robotPermission(robots.text, agent, productPath);
    const where = `product pages such as ${productPath.length > 120 ? productPath.slice(0, 117) + "..." : productPath}`;
    const evidence = missing ? "No robots.txt (HTTP 404): no crawler is blocked by robots rules."
      : `${agent} is ${allowed ? "allowed" : "blocked"} for ${where} by the store's robots.txt.`;
    const status: Status = role === "search" ? (allowed ? "pass" : "review") : "info";
    return { agent, operator, role, status, allowed, evidence };
  });
}

// ---- Sitemaps -------------------------------------------------------------

const PRODUCT_PATH = /\/(?:products?|p|item|shop)\/[^/?#]+/i;

function locs(xml: string): string[] {
  return [...xml.matchAll(/<(?:[\w-]+:)?loc>\s*([^<\s]{1,2048})\s*<\/(?:[\w-]+:)?loc>/gi)].map(m => m[1].replace(/&amp;/g, "&"));
}

function sameOriginHttps(value: string, origin: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password) return null;
    url.hash = "";
    return url.href;
  } catch { return null; }
}

export type SitemapSummary = {
  kind: "index" | "urlset" | "unreadable";
  productSitemap: string | null; // child sitemap to fetch next, from an index
  productUrls: string[];          // same-origin product page URLs, capped
  urlCount: number;
};

export function parseSitemap(resource: TextResource, origin: string, limit = 3): SitemapSummary {
  const xml = resource.text.trim();
  if (resource.status === null || resource.status < 200 || resource.status >= 300 || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    return { kind: "unreadable", productSitemap: null, productUrls: [], urlCount: 0 };
  }
  const root = /^(?:<\?xml\b[^?]*\?>\s*)?<((?:[\w-]+:)?(urlset|sitemapindex))(?=[\s>])/i.exec(xml);
  if (!root || !new RegExp(`</${root[1]}>\\s*$`, "i").test(xml)) {
    return { kind: "unreadable", productSitemap: null, productUrls: [], urlCount: 0 };
  }
  const urls = locs(xml).map(u => sameOriginHttps(u, origin)).filter((u): u is string => !!u);
  if (root[2].toLowerCase() === "sitemapindex") {
    const product = urls.find(u => /product/i.test(new URL(u).pathname)) ?? null;
    return { kind: "index", productSitemap: product, productUrls: [], urlCount: urls.length };
  }
  const products = urls.filter(u => PRODUCT_PATH.test(new URL(u).pathname));
  return { kind: "urlset", productSitemap: null, productUrls: products.slice(0, limit), urlCount: urls.length };
}

export function detectPlatform(html: string): "shopify" | "unknown" {
  return /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(html) ? "shopify" : "unknown";
}

// ---- Product structured data ---------------------------------------------

export type ProductRecord = {
  source: "json-ld" | "shopify-catalog";
  url: string | null;
  name: string | null;
  description: string | null;
  hasImage: boolean;
  brand: string | null;
  gtin: string | null;
  mpn: string | null;
  sku: string | null;
  price: number | null;
  currency: string | null;
  availability: string | null;
  ratingCount: number | null;
  hasShipping: boolean;
  hasReturnPolicy: boolean;
  variants: number;
};

const str = (v: unknown, max = 500): string | null => {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v !== "string") return null;
  const s = stripHtml(v).trim();
  return s ? s.slice(0, max) : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const typesOf = (o: Record<string, unknown>): string[] =>
  (Array.isArray(o["@type"]) ? o["@type"] : [o["@type"]]).filter((t): t is string => typeof t === "string").map(t => t.replace(/^.*[/#]/, ""));
const first = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);
const asObject = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function fromJsonLd(o: Record<string, unknown>, pageUrl: string, variants: number): ProductRecord {
  const offersRaw = o.offers;
  const offerList = (Array.isArray(offersRaw) ? offersRaw : [offersRaw]).map(asObject).filter((x): x is Record<string, unknown> => !!x);
  const offer = offerList[0] ?? null;
  const price = offer ? num(offer.price ?? offer.lowPrice ?? asObject(offer.priceSpecification)?.price) : null;
  const currency = offer ? str(offer.priceCurrency ?? asObject(offer.priceSpecification)?.priceCurrency, 8) : null;
  const availability = offer ? str(offer.availability, 120)?.replace(/^.*[/#]/, "") ?? null : null;
  const brandValue = first(o.brand);
  const brand = str(asObject(brandValue)?.name ?? brandValue, 120);
  const rating = asObject(o.aggregateRating);
  const ratingCount = rating ? num(rating.reviewCount ?? rating.ratingCount) : Array.isArray(o.review) ? o.review.length : null;
  const gtin = str(o.gtin ?? o.gtin13 ?? o.gtin12 ?? o.gtin14 ?? o.gtin8 ?? o.isbn ?? offer?.gtin ?? offer?.gtin13 ?? offer?.gtin12, 32);
  return {
    source: "json-ld",
    url: str(o.url, 2048) ?? pageUrl,
    name: str(o.name, 300),
    description: str(o.description, 2000),
    hasImage: !!first(o.image),
    brand,
    gtin,
    mpn: str(o.mpn ?? offer?.mpn, 64),
    sku: str(o.sku ?? offer?.sku, 64),
    price,
    currency,
    availability,
    ratingCount,
    hasShipping: offerList.some(x => !!x.shippingDetails),
    hasReturnPolicy: !!(o.hasMerchantReturnPolicy ?? offer?.hasMerchantReturnPolicy),
    variants,
  };
}

export type ProductPageAnalysis = {
  url: string;
  products: ProductRecord[];
  jsonLdBlocks: number;
  invalidBlocks: number;
  priceVisible: boolean | null; // structured price also shown on the page
  javascriptOnly: boolean;
};

export function extractProducts(html: string, pageUrl: string): ProductPageAnalysis {
  const blocks = [...html.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)].filter(m => attrs(m[1]).type?.toLowerCase() === "application/ld+json");
  const products: ProductRecord[] = [];
  let invalid = 0;
  const visit = (value: unknown, depth: number) => {
    if (depth > 64 || products.length >= 20) return;
    if (Array.isArray(value)) { value.forEach(v => visit(v, depth + 1)); return; }
    const o = asObject(value);
    if (!o) return;
    const types = typesOf(o);
    if (types.includes("ProductGroup")) {
      const variants = Array.isArray(o.hasVariant) ? o.hasVariant.length : 0;
      const firstVariant = asObject(first(o.hasVariant));
      // Group-level facts (brand, description) fill in what the variant omits.
      products.push(fromJsonLd({ ...o, ...(firstVariant ?? {}), brand: firstVariant?.brand ?? o.brand, description: firstVariant?.description ?? o.description }, pageUrl, variants));
      return;
    }
    if (types.includes("Product")) { products.push(fromJsonLd(o, pageUrl, 1)); return; }
    if (o["@graph"]) visit(o["@graph"], depth + 1);
    if (o.mainEntity) visit(o.mainEntity, depth + 1);
  };
  for (const block of blocks) {
    try { visit(JSON.parse(block[2]), 0); } catch { invalid++; }
  }
  const body = html.match(/<body\b[^>]*>([^]*?)<\/body>/i)?.[1] ?? html;
  const visible = stripHtml(body);
  const price = products.find(p => p.price !== null)?.price ?? null;
  let priceVisible: boolean | null = null;
  if (price !== null && visible) {
    const forms = new Set([price.toFixed(2), String(price), price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]);
    priceVisible = [...forms].some(f => visible.includes(f));
  }
  return { url: pageUrl, products, jsonLdBlocks: blocks.length, invalidBlocks: invalid, priceVisible,
    javascriptOnly: /<script\b/i.test(body) && !visible.trim() };
}

// ---- Shopify public catalog ----------------------------------------------

export type CatalogSummary = {
  products: number;
  variants: number;
  missingDescription: number;
  missingImage: number;
  missingType: number;
  variantsMissingBarcode: number;
  variantsMissingSku: number;
  sample: ProductRecord[];
};

export function analyzeCatalog(resource: TextResource, origin: string): CatalogSummary | null {
  if (resource.status === null || resource.status < 200 || resource.status >= 300) return null;
  let data: unknown;
  try { data = JSON.parse(resource.text); } catch { return null; }
  const list = asObject(data)?.products;
  if (!Array.isArray(list)) return null;
  const summary: CatalogSummary = { products: 0, variants: 0, missingDescription: 0, missingImage: 0, missingType: 0, variantsMissingBarcode: 0, variantsMissingSku: 0, sample: [] };
  for (const raw of list.slice(0, 250)) {
    const p = asObject(raw);
    if (!p) continue;
    summary.products++;
    const variants = (Array.isArray(p.variants) ? p.variants : []).map(asObject).filter((v): v is Record<string, unknown> => !!v);
    summary.variants += variants.length;
    const description = str(p.body_html, 2000);
    if (!description || description.length < 50) summary.missingDescription++;
    if (!Array.isArray(p.images) || p.images.length === 0) summary.missingImage++;
    if (!str(p.product_type)) summary.missingType++;
    for (const v of variants) {
      if (!str(v.barcode)) summary.variantsMissingBarcode++;
      if (!str(v.sku)) summary.variantsMissingSku++;
    }
    if (summary.sample.length < 3) {
      const v = variants[0] ?? {};
      const handle = str(p.handle, 200);
      summary.sample.push({
        source: "shopify-catalog", url: handle ? `${origin}/products/${encodeURIComponent(handle)}` : null,
        name: str(p.title, 300), description, hasImage: Array.isArray(p.images) && p.images.length > 0,
        brand: str(p.vendor, 120), gtin: str(v.barcode, 32), mpn: null, sku: str(v.sku, 64),
        price: num(v.price), currency: null, availability: typeof v.available === "boolean" ? (v.available ? "InStock" : "OutOfStock") : null,
        ratingCount: null, hasShipping: false, hasReturnPolicy: false, variants: variants.length,
      });
    }
  }
  return summary;
}

// ---- Product completeness -------------------------------------------------

export type AttributeCheck = { id: string; label: string; required: boolean; present: boolean; why: string };

// "Required" means agent shopping surfaces and merchant feeds commonly need it
// to show or compare a product; "recommended" helps comparisons. This is our
// editorial checklist, not a published ranking formula.
export const ATTRIBUTES = {
  name: { label: "Product name", required: true, why: "Agents quote the name when they recommend a product." },
  description: { label: "Description (50+ characters)", required: true, why: "Agents match shopper needs against what the product does." },
  image: { label: "Image", required: true, why: "Shopping answers show product images." },
  brand: { label: "Brand", required: true, why: "Shoppers often ask for a brand; agents filter on it." },
  price: { label: "Price with currency", required: true, why: "Budget questions (\"under $100\") need a machine-readable price." },
  availability: { label: "Stock status", required: true, why: "Agents avoid recommending products they cannot confirm are in stock." },
  identifier: { label: "GTIN or MPN", required: true, why: "A global identifier lets agents match your product across stores and reviews." },
  sku: { label: "SKU", required: false, why: "Needed to place an order for the right variant." },
  reviews: { label: "Ratings or reviews", required: false, why: "Agents weigh review evidence when choosing between options." },
  shipping: { label: "Shipping details", required: false, why: "Delivery cost and time often decide a recommendation." },
  returns: { label: "Return policy", required: false, why: "Return terms are a common shopper question." },
} as const;
type AttributeId = keyof typeof ATTRIBUTES;
const ATTR_IDS = Object.keys(ATTRIBUTES) as AttributeId[];

export function auditProduct(p: ProductRecord): AttributeCheck[] {
  // Shopify's public catalog has no shipping or return fields; don't penalize
  // what that source cannot express.
  const catalog = p.source === "shopify-catalog";
  const present: Record<AttributeId, boolean> = {
    name: !!p.name,
    description: (p.description?.length ?? 0) >= 50,
    image: p.hasImage,
    brand: !!p.brand,
    price: p.price !== null && (catalog || !!p.currency),
    availability: !!p.availability,
    identifier: !!(p.gtin || p.mpn),
    sku: !!p.sku,
    reviews: (p.ratingCount ?? 0) > 0,
    shipping: p.hasShipping || catalog,
    returns: p.hasReturnPolicy || catalog,
  };
  return ATTR_IDS.map(id => ({ id, ...ATTRIBUTES[id], present: present[id] }));
}

// ---- Report ----------------------------------------------------------------

export type StoreFinding = { id: string; label: string; status: Status; evidence: string; action: string };
export type Fix = { id: string; priority: 1 | 2 | 3; title: string; detail: string; affects: string };
export type ProductAudit = { url: string | null; name: string | null; source: ProductRecord["source"]; readable: boolean; checks: AttributeCheck[]; requiredMissing: number };

export type ShelfReport = {
  checkVersion: string;
  storeUrl: string;
  platform: "shopify" | "unknown";
  agentAccess: AgentAccess[];
  findings: StoreFinding[];
  products: ProductAudit[];
  catalog: CatalogSummary | null;
  fixes: Fix[];
  limitations: string[];
};

export type ShelfInputs = {
  storeUrl: string;
  platform: "shopify" | "unknown";
  robots: TextResource;
  productPath: string;
  sitemap: SitemapSummary | null;
  pages: ProductPageAnalysis[];
  catalog: CatalogSummary | null;
  limitations?: string[];
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export function composeReport(input: ShelfInputs): ShelfReport {
  const agentAccess = analyzeAgentAccess(input.robots, input.productPath);
  const products: ProductAudit[] = [];
  const unreadable = (ATTR_IDS).map(id => ({ id, ...ATTRIBUTES[id], present: false }));
  for (const page of input.pages) {
    if (!page.products.length) {
      // A page an agent cannot read still counts as a product that is not ready.
      products.push({ url: page.url, name: null, source: "json-ld", readable: false, checks: unreadable, requiredMissing: unreadable.filter(c => c.required).length });
      continue;
    }
    for (const p of page.products.slice(0, 3)) {
      const checks = auditProduct(p);
      products.push({ url: p.url, name: p.name, source: p.source, readable: true, checks, requiredMissing: checks.filter(c => c.required && !c.present).length });
    }
  }
  if (!products.length && input.catalog) {
    for (const p of input.catalog.sample) {
      const checks = auditProduct(p);
      products.push({ url: p.url, name: p.name, source: p.source, readable: true, checks, requiredMissing: checks.filter(c => c.required && !c.present).length });
    }
  }

  const findings: StoreFinding[] = [];
  const blockedSearch = agentAccess.filter(a => a.role === "search" && a.status === "review");
  const unknownSearch = agentAccess.some(a => a.role === "search" && a.status === "unknown");
  findings.push({
    id: "search-crawlers", label: "AI search crawlers can reach product pages",
    status: unknownSearch ? "unknown" : blockedSearch.length ? "review" : "pass",
    evidence: unknownSearch ? "robots.txt could not be read." : blockedSearch.length ? `Blocked: ${blockedSearch.map(a => a.agent).join(", ")}.` : "All AI search crawlers checked are allowed by robots.txt.",
    action: "Allow AI search crawlers on product pages. Blocking training crawlers (GPTBot, ClaudeBot) is a separate choice and does not remove you from AI search. Google-Extended is different: Gemini's search grounding skips pages that block it.",
  });

  const sm = input.sitemap;
  findings.push({
    id: "product-sitemap", label: "Product pages listed in a sitemap",
    status: !sm ? "unknown" : sm.productUrls.length || sm.productSitemap ? "pass" : "review",
    evidence: !sm ? "Sitemap was not checked." : sm.kind === "unreadable" ? "No readable XML sitemap was found." :
      sm.productUrls.length ? `Product URLs found in the sitemap (${sm.urlCount} URLs checked).` : "The sitemap did not list any recognizable product pages.",
    action: "List every product page in your sitemap and reference the sitemap in robots.txt so crawlers find new products quickly.",
  });

  const sampled = input.pages.length;
  const withData = input.pages.filter(p => p.products.length > 0).length;
  const jsOnly = input.pages.filter(p => p.javascriptOnly).length;
  findings.push({
    id: "product-schema", label: "Product pages carry machine-readable product data",
    status: !sampled ? "unknown" : withData === sampled ? "pass" : "review",
    evidence: !sampled ? "No product pages were sampled." : `${withData} of ${sampled} sampled product pages include schema.org Product data${jsOnly ? `; ${jsOnly} rendered only with JavaScript` : ""}.`,
    action: "Add schema.org Product markup (JSON-LD) with offers, price, currency, availability, brand and GTIN to every product page, in the HTML the server sends.",
  });

  const priced = input.pages.filter(p => p.priceVisible !== null);
  const mismatched = priced.filter(p => p.priceVisible === false).length;
  findings.push({
    id: "price-consistency", label: "Structured price matches the price shown",
    status: !priced.length ? "unknown" : mismatched ? "review" : "pass",
    evidence: !priced.length ? "No structured prices were available to compare." : `${priced.length - mismatched} of ${priced.length} pages show the same price that their structured data declares.`,
    action: "Keep structured data in sync with the visible price. Agents and merchant programs reject or demote products whose data disagrees with the page.",
  });

  if (input.catalog) {
    const c = input.catalog;
    findings.push({
      id: "catalog-identifiers", label: "Catalog variants have barcodes (GTIN)",
      status: c.variants === 0 ? "unknown" : c.variantsMissingBarcode === 0 ? "pass" : "review",
      evidence: `${c.variants - c.variantsMissingBarcode} of ${c.variants} variants across ${c.products} public catalog products have a barcode.`,
      action: "Fill in barcodes (GTIN/UPC/EAN) for every variant in Shopify. Agents use them to match your product to reviews and price comparisons.",
    });
    findings.push({
      id: "catalog-content", label: "Catalog products have descriptions and images",
      status: c.missingDescription + c.missingImage === 0 ? "pass" : "review",
      evidence: `${c.missingDescription} of ${c.products} products have a missing or very short description; ${c.missingImage} have no image.`,
      action: "Write a factual description for each product: what it is, who it is for, key specs and materials.",
    });
  }

  const fixes: Fix[] = [];
  if (blockedSearch.length) fixes.push({ id: "unblock", priority: 1, title: `Unblock ${blockedSearch.map(a => a.agent).join(", ")}`,
    detail: "Edit robots.txt so AI search crawlers may read /products/ pages.", affects: "Every product" });
  if (sampled && withData < sampled) fixes.push({ id: "add-schema", priority: 1, title: "Add Product structured data to product pages",
    detail: "Include offers (price, currency, availability), brand and GTIN in server-rendered JSON-LD.", affects: `${sampled - withData} of ${sampled} sampled pages` });
  const missingCounts = new Map<string, { label: string; required: boolean; count: number }>();
  const readable = products.filter(p => p.readable);
  // Unreadable pages are covered by the structured-data fix above.
  for (const p of readable) for (const c of p.checks) if (!c.present) {
    const e = missingCounts.get(c.id) ?? { label: c.label, required: c.required, count: 0 };
    e.count++; missingCounts.set(c.id, e);
  }
  for (const [id, e] of [...missingCounts].sort((a, b) => Number(b[1].required) - Number(a[1].required) || b[1].count - a[1].count)) {
    fixes.push({ id: `attr-${id}`, priority: e.required ? 2 : 3, title: `Add ${e.label.toLowerCase()}`,
      detail: ATTRIBUTES[id as AttributeId].why,
      affects: `${e.count} of ${readable.length} products with data (${pct(e.count, readable.length)}%)` });
  }
  if (input.catalog?.variantsMissingBarcode) fixes.push({ id: "barcodes", priority: 2, title: "Fill in variant barcodes in Shopify",
    detail: "Add GTIN/UPC/EAN barcodes in each variant's inventory settings.", affects: `${input.catalog.variantsMissingBarcode} of ${input.catalog.variants} variants` });
  if (mismatched) fixes.push({ id: "price-sync", priority: 2, title: "Make structured prices match visible prices",
    detail: "Regenerate JSON-LD from the same price source the page displays.", affects: `${mismatched} sampled pages` });
  if (sm && !sm.productUrls.length && !sm.productSitemap) fixes.push({ id: "sitemap", priority: 3, title: "List product pages in the sitemap",
    detail: "Publish a sitemap that includes every product URL and reference it in robots.txt.", affects: "Product discovery" });
  fixes.sort((a, b) => a.priority - b.priority);

  const limitations = [
    "Readiness checks only: this scan does not measure how often AI assistants recommend the store.",
    "Static HTML only: content rendered by JavaScript is not examined.",
    `Sampled ${sampled} product page(s)${input.catalog ? ` and up to 250 public catalog products` : ""}; other products may differ.`,
    "Robots rules describe what crawlers are asked to do; they do not prove a crawler visited, and CDN or firewall rules can still block access.",
    ...(input.limitations ?? []),
  ];
  return { checkVersion, storeUrl: input.storeUrl, platform: input.platform, agentAccess, findings, products, catalog: input.catalog, fixes, limitations };
}
