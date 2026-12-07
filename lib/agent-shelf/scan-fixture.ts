// Runs the same analysis pipeline the live collector uses, over a fixture.
import { composeReport, detectPlatform, extractProducts, parseSitemap, analyzeCatalog, type ShelfReport } from "./readiness.ts";
import { fixtureOrigin, type StoreFixture } from "./fixtures.ts";

export function scanFixture(store: StoreFixture): ShelfReport {
  const sitemap = parseSitemap(store.sitemap, fixtureOrigin);
  const pages = sitemap.productUrls.map(url => {
    const page = store.pages.find(p => p.url === url);
    return extractProducts(page?.html ?? "", url);
  });
  const platform = detectPlatform(store.homepage);
  return composeReport({
    storeUrl: `${fixtureOrigin}/`, platform, robots: store.robots,
    productPath: sitemap.productUrls[0] ? new URL(sitemap.productUrls[0]).pathname : "/products/",
    sitemap, pages, catalog: platform === "shopify" ? analyzeCatalog(store.catalog, fixtureOrigin) : null,
    limitations: ["Fictional demonstration store; not a customer result."],
  });
}
