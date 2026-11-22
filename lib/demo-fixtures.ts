/** Public, synthetic fixtures. No network access, customer data, or AI responses. */
export const demoOrigin = "https://flowledger.example/";
export const demoVersion = "flowledger-technical-v1";
export const demoFixtures = {
  before: {
    html: `<!doctype html><html lang="en"><head><title>Welcome</title><meta name="robots" content="noindex"></head><body><h1>Work smarter.</h1><p>Welcome to FlowLedger. We help teams do more with less.</p><a href="/contact">Talk to us</a></body></html>`,
    robots: "User-agent: *\nDisallow: /\n",
    sitemap: "Not found",
    sitemapStatus: 404,
  },
  after: {
    html: `<!doctype html>
<html lang="en"><head>
<title>FlowLedger — Invoice approval software for finance teams</title>
<meta name="description" content="Route supplier invoices for approval, track decisions, and export approved records. FlowLedger is a fictional software product used in this controlled demonstration.">
<meta name="robots" content="index,follow">
<link rel="canonical" href="https://flowledger.example/">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"FlowLedger","applicationCategory":"BusinessApplication","description":"Fictional invoice approval software used in a Citemotive demonstration.","url":"https://flowledger.example/"}</script>
</head><body>
<header><nav><a href="/features">Features</a><a href="/pricing">Pricing</a><a href="/integrations">Integrations</a></nav></header>
<main><h1>Invoice approvals with a clear record of every decision.</h1>
<p>FlowLedger is a fictional invoice approval tool for small finance teams. In this example product, a finance operator records a supplier invoice, assigns a reviewer, and tracks approval before exporting the approved record. The product description is specific so a buyer can understand the workflow without requesting a sales call.</p>
<h2>Who is it for?</h2><p>The intended users are finance managers coordinating invoice reviews across a growing software company. The example focuses on approval tracking rather than payment execution. It does not move money, replace an accounting ledger, or make accounting decisions for the customer.</p>
<h2>How the workflow works</h2><p>Add the invoice details, choose an authorized reviewer, and attach the purchase reference. Reviewers can record an approval or explain why more information is needed. The finance team sees the decision history and can export approved records for its existing accounting process. Permissions and retention would be agreed with the customer before any real deployment.</p>
<h2>Evaluate the fit</h2><p>Read the <a href="/pricing">pricing explanation</a>, compare the <a href="/features">supported workflow</a>, and inspect the <a href="/integrations">integration boundaries</a>. These links illustrate discoverable buyer-information paths; the audit does not fetch those destination pages or prove their quality. All product capabilities in this fixture are fictional, not claims about an operating company.</p>
</main></body></html>`,
    robots: "User-agent: *\nAllow: /\nSitemap: https://flowledger.example/sitemap.xml\n",
    sitemap: '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://flowledger.example/</loc></url></urlset>',
    sitemapStatus: 200,
  },
} as const;
export type DemoVariant = keyof typeof demoFixtures;
export const demoChanges = [
  { title: "Make intentional access explicit", detail: "Remove the fixture's blanket crawler block and noindex directive. On a real site, confirm that these restrictions are accidental before changing them." },
  { title: "Explain the product to a buyer", detail: "Replace a generic headline with a product-specific title, description, use case, workflow boundaries, and buyer-information links." },
  { title: "Add consistent page references", detail: "Add a canonical URL, a sitemap and parseable product markup. These are technical checks, not special AI ranking requirements." },
];
