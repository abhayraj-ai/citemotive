import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { ShelfDemo } from "@/app/ui/shelf-demo";

export const metadata: Metadata = {
  title: "Agent Shelf readiness demo | Citemotive",
  description: "See whether AI shopping agents can find, read and compare a store's products. A fictional before-and-after store, not a customer case study.",
};

export default function ShelfDemoPage() {
  return <><SiteHeader /><main className="shell demo-main">
    <p className="eyebrow">AGENT SHELF</p>
    <h1>Can AI agents shop your store?</h1>
    <p className="demo-intro">AI assistants now research and buy products for people. They can only recommend what they can read: crawler access, product data, prices, stock and identifiers. This scan checks each of those, product by product.</p>
    <p className="demo-actions"><Link className="text-link" href="/demo">See the website discovery demo</Link><Link className="text-link" href="/methodology">How we measure</Link></p>
    <ShelfDemo />
  </main><SiteFooter /></>;
}
