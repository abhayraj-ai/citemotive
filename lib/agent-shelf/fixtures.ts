// Fictional store used by the Agent Shelf demo and tests. "Lumen & Pine" is
// invented; no real store, product or customer is represented.
import type { TextResource } from "./readiness.ts";

export const fixtureOrigin = "https://lumen-and-pine.example.com";

type Page = { url: string; html: string };
export type StoreFixture = {
  label: string;
  homepage: string;
  robots: TextResource;
  sitemap: TextResource;
  catalog: TextResource;
  pages: Page[];
};

const shell = (title: string, body: string, jsonLd: unknown[] = []) => `<!doctype html><html><head><title>${title}</title>
<script src="https://cdn.shopify.com/s/files/theme.js"></script>
${jsonLd.map(d => `<script type="application/ld+json">${JSON.stringify(d)}</script>`).join("\n")}
</head><body>${body}</body></html>`;

const products = [
  { handle: "linen-desk-lamp", title: "Linen Desk Lamp", price: "89.00", gtin: "0840123400011", sku: "LP-LAMP-01",
    description: "A dimmable LED desk lamp with a washable linen shade, warm 2700K light and a USB-C port in the base. Made for small home offices." },
  { handle: "oak-monitor-riser", title: "Oak Monitor Riser", price: "129.00", gtin: "0840123400028", sku: "LP-RISER-02",
    description: "A solid white-oak monitor riser that lifts screens 10 cm, with a cable slot and room for a keyboard underneath. Holds up to 25 kg." },
  { handle: "wool-felt-desk-mat", title: "Wool Felt Desk Mat", price: "49.00", gtin: "0840123400035", sku: "LP-MAT-03",
    description: "A 90 × 40 cm desk mat in 4 mm merino wool felt with a natural cork backing that stays put without adhesive." },
];
const url = (handle: string) => `${fixtureOrigin}/products/${handle}`;

const sitemap: TextResource = { status: 200, text: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${fixtureOrigin}/</loc></url>
${products.map(p => `<url><loc>${url(p.handle)}</loc></url>`).join("\n")}
<url><loc>${fixtureOrigin}/pages/about</loc></url>
</urlset>` };

function catalog(complete: boolean): TextResource {
  return { status: 200, text: JSON.stringify({ products: products.map((p, i) => ({
    title: p.title, handle: p.handle, vendor: "Lumen & Pine",
    body_html: complete || i === 0 ? `<p>${p.description}</p>` : "<p>New!</p>",
    product_type: complete || i !== 2 ? "Home office" : "",
    images: [{ src: `https://cdn.shopify.com/${p.handle}.jpg` }],
    variants: [{ sku: p.sku, barcode: complete || i === 0 ? p.gtin : null, price: p.price, available: true }],
  })) }) };
}

function fullProduct(p: typeof products[number]) {
  return {
    "@context": "https://schema.org", "@type": "Product", name: p.title, description: p.description,
    image: `https://cdn.shopify.com/${p.handle}.jpg`, brand: { "@type": "Brand", name: "Lumen & Pine" },
    sku: p.sku, gtin13: p.gtin, url: url(p.handle),
    aggregateRating: { "@type": "AggregateRating", ratingValue: 4.7, reviewCount: 38 },
    offers: { "@type": "Offer", price: p.price, priceCurrency: "CAD", availability: "https://schema.org/InStock",
      shippingDetails: { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "CAD" } },
      hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", merchantReturnDays: 30 } },
  };
}

export const beforeStore: StoreFixture = {
  label: "Before",
  homepage: shell("Lumen & Pine", "<h1>Calm tools for small desks</h1>"),
  // A common pattern: a blanket "block AI bots" rule that also removes the
  // store from AI search, not just from training.
  robots: { status: 200, text: `User-agent: *
Disallow: /cart
Disallow: /checkout

User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot
Disallow: /

User-agent: PerplexityBot
Disallow: /

Sitemap: ${fixtureOrigin}/sitemap.xml
` },
  sitemap,
  catalog: catalog(false),
  pages: [
    // Partial markup: no brand, no GTIN, no stock status, price differs from the page.
    { url: url(products[0].handle), html: shell(products[0].title,
      `<h1>${products[0].title}</h1><p>${products[0].description}</p><p class="price">$95.00</p>`,
      [{ "@context": "https://schema.org", "@type": "Product", name: products[0].title, description: products[0].description,
        image: "https://cdn.shopify.com/linen-desk-lamp.jpg", offers: { "@type": "Offer", price: "89.00", priceCurrency: "CAD" } }]) },
    // No structured data at all.
    { url: url(products[1].handle), html: shell(products[1].title, `<h1>${products[1].title}</h1><p>New!</p><p class="price">$129.00</p>`) },
    // Rendered only by JavaScript: nothing for a static crawler to read.
    { url: url(products[2].handle), html: shell(products[2].title, `<div id="app"></div><script>window.renderProduct("${products[2].handle}")</script>`) },
  ],
};

export const afterStore: StoreFixture = {
  label: "After",
  homepage: beforeStore.homepage,
  robots: { status: 200, text: `User-agent: *
Disallow: /cart
Disallow: /checkout

# Training opt-out kept; AI search allowed.
User-agent: GPTBot
Disallow: /

Sitemap: ${fixtureOrigin}/sitemap.xml
` },
  sitemap,
  catalog: catalog(true),
  pages: products.map(p => ({ url: url(p.handle), html: shell(p.title,
    `<h1>${p.title}</h1><p>${p.description}</p><p class="price">$${p.price}</p>`, [fullProduct(p)]) })),
};
