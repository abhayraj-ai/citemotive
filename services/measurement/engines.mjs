// Server-only adapters for official AI APIs with web search. Keys come from the
// environment, travel only in request headers and never appear in errors,
// results or logs. An engine whose key is missing is simply not created.
//
// API answers can differ from the consumer apps (ChatGPT, Gemini, Perplexity);
// every sample records method "api" so reports never present them as app results.

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export class EngineError extends Error {
  constructor(code) { super(code); this.name = "EngineError"; this.code = code; }
}

async function postJson(url, headers, body, signal, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal, redirect: "error" });
  } catch {
    if (signal?.aborted) throw new EngineError("ENGINE_TIMEOUT");
    throw new EngineError("ENGINE_UNREACHABLE");
  }
  // Status code only: provider error bodies can echo request details.
  if (response.status === 429) throw new EngineError("ENGINE_RATE_LIMITED");
  if (response.status === 401 || response.status === 403) throw new EngineError("ENGINE_AUTH");
  if (!response.ok) throw new EngineError(`ENGINE_HTTP_${response.status}`);
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) throw new EngineError("ENGINE_RESPONSE_TOO_LARGE");
  try { return JSON.parse(text); } catch { throw new EngineError("ENGINE_BAD_RESPONSE"); }
}

const isUrl = value => typeof value === "string" && /^https?:\/\//i.test(value);
const domainLike = value => typeof value === "string" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value.trim());

// OpenAI Responses API with the web_search tool.
// Text: output[type=message].content[type=output_text].text
// Sources: ...content[].annotations[type=url_citation].url
export function parseOpenAI(json) {
  const parts = (json?.output ?? []).filter(item => item?.type === "message").flatMap(item => item.content ?? []).filter(c => c?.type === "output_text");
  const text = parts.map(p => p.text ?? "").join("\n").trim();
  const citations = parts.flatMap(p => p.annotations ?? []).filter(a => a?.type === "url_citation" && isUrl(a.url)).map(a => a.url);
  if (!text) throw new EngineError("ENGINE_EMPTY_ANSWER");
  return { text, citations: [...new Set(citations)] };
}

// Perplexity Sonar (OpenAI-compatible chat completions).
// Text: choices[0].message.content. Sources: search_results[].url, or citations[].
export function parsePerplexity(json) {
  const text = String(json?.choices?.[0]?.message?.content ?? "").trim();
  const fromResults = (json?.search_results ?? []).map(r => r?.url).filter(isUrl);
  const citations = fromResults.length ? fromResults : (json?.citations ?? []).filter(isUrl);
  if (!text) throw new EngineError("ENGINE_EMPTY_ANSWER");
  return { text, citations: [...new Set(citations)] };
}

// Gemini generateContent with the google_search tool.
// Text: candidates[0].content.parts[].text.
// Sources: groundingMetadata.groundingChunks[].web. Its uri is a Google redirect
// link, so the title (the source domain) is used to match brand domains.
export function parseGemini(json) {
  const candidate = json?.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).map(p => p?.text ?? "").join("").trim();
  const citations = (candidate?.groundingMetadata?.groundingChunks ?? []).map(c => c?.web).filter(Boolean)
    .map(web => domainLike(web.title) ? `https://${web.title.trim().toLowerCase()}/` : web.uri).filter(isUrl);
  if (!text) throw new EngineError("ENGINE_EMPTY_ANSWER");
  return { text, citations: [...new Set(citations)] };
}

const DEFINITIONS = {
  openai: {
    label: "ChatGPT (OpenAI API, web search)", envKey: "OPENAI_API_KEY",
    request: (key, model, prompt) => ["https://api.openai.com/v1/responses", { authorization: `Bearer ${key}` },
      { model, input: prompt, tools: [{ type: "web_search" }] }],
    parse: parseOpenAI,
  },
  perplexity: {
    label: "Perplexity (Sonar API)", envKey: "PERPLEXITY_API_KEY",
    request: (key, model, prompt) => ["https://api.perplexity.ai/chat/completions", { authorization: `Bearer ${key}` },
      { model, messages: [{ role: "user", content: prompt }] }],
    parse: parsePerplexity,
  },
  gemini: {
    label: "Gemini (Gemini API, Google Search grounding)", envKey: "GEMINI_API_KEY",
    request: (key, model, prompt) => [`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": key },
      { contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }],
    parse: parseGemini,
  },
};

// engineConfigs: [{ id: "openai", model: "…", usdPerCall: 0.03 }, …]
// Model names and prices change often, so both must come from configuration.
export function createEngines(engineConfigs, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const engines = [], skipped = [];
  for (const config of engineConfigs) {
    const def = DEFINITIONS[config?.id];
    if (!def || !Object.hasOwn(DEFINITIONS, config.id)) throw new EngineError("ENGINE_UNKNOWN");
    if (typeof config.model !== "string" || !/^[\w.:-]{1,80}$/.test(config.model)) throw new EngineError("ENGINE_MODEL_REQUIRED");
    if (!(typeof config.usdPerCall === "number" && config.usdPerCall >= 0 && Number.isFinite(config.usdPerCall))) throw new EngineError("ENGINE_PRICE_REQUIRED");
    const key = env[def.envKey];
    if (!key) { skipped.push({ id: config.id, reason: `${def.envKey} is not set` }); continue; }
    engines.push({
      id: config.id, label: def.label, model: config.model, method: "api", usdPerCall: config.usdPerCall,
      async ask(prompt, signal) {
        const [url, headers, body] = def.request(key, config.model, prompt);
        return def.parse(await postJson(url, headers, body, signal, fetchImpl));
      },
    });
  }
  return { engines, skipped };
}
