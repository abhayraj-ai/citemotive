// Finds tracked brands in one AI answer. Deterministic string matching only:
// no model judges the answer, so every observation can be checked by a person.

export type Brand = { id: string; names: string[]; domains: string[] };
export type Answer = { text: string; citations: string[] };

export type BrandObservation = {
  brandId: string;
  mentioned: boolean;     // a name appears as a whole word or phrase
  linked: boolean;        // a cited URL is on one of the brand's domains
  position: number | null; // 1 = first tracked brand named in the answer
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function firstIndex(text: string, names: string[]): number {
  let best = -1;
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    // Letters/digits on either side mean a different word ("Apple" in "pineapple").
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, "iu");
    const m = re.exec(text);
    if (m && (best < 0 || m.index < best)) best = m.index;
  }
  return best;
}

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
}

export function observe(answer: Answer, brands: Brand[]): BrandObservation[] {
  const text = answer.text.slice(0, 200_000);
  const hosts = answer.citations.map(hostOf).filter((h): h is string => !!h);
  const found = brands.map(b => ({ b, at: firstIndex(text, b.names) }));
  const order = found.filter(f => f.at >= 0).sort((x, y) => x.at - y.at).map(f => f.b.id);
  return found.map(({ b, at }) => {
    const domains = b.domains.map(d => d.toLowerCase().replace(/^www\./, ""));
    return {
      brandId: b.id,
      mentioned: at >= 0,
      linked: hosts.some(h => domains.some(d => h === d || h.endsWith(`.${d}`))),
      position: at >= 0 ? order.indexOf(b.id) + 1 : null,
    };
  });
}
