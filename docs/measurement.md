# AI-answer measurement core

Status: implemented and tested with mocked engines. Not yet run against live APIs.

Measures how often AI engines name and link a brand for a panel of shopping prompts, run many times, and reports each rate with a 95% range. This is "shelf share" for Agent Shelf and the visibility baseline for the managed pilot.

## Method

- **Repeated sampling.** Each prompt runs `runsPerPrompt` times per engine. AI answers vary from run to run, so a single answer is an anecdote.
- **Deterministic detection** (`lib/measurement/detect.ts`). A brand is *named* when one of its names appears as a whole word or phrase ("Apple" does not match "pineapple"). It is *linked* when a cited source is on one of its domains. *Named first* means it was the first tracked brand in the answer. No model judges the answers, so a person can check every observation against the stored raw text.
- **Ranges** (`lib/measurement/stats.ts`). Wilson 95% score intervals. Under 50 answers a result is labelled *anecdotal*, following the IAB measurement framework's threshold. Two brands are only reported as different when their ranges do not overlap.
- **Provenance.** Every sample stores engine, model, method (`api`), prompt, run number, time, raw text and cited URLs. API answers can differ from the consumer apps; reports must say so.

## Engines

`services/measurement/engines.mjs` calls the official APIs with web search on:

| Engine | API | Sources used for "linked" |
| --- | --- | --- |
| `openai` | Responses API, `web_search` tool | `url_citation` annotations |
| `perplexity` | Sonar chat completions | `search_results[].url`, else `citations[]` |
| `gemini` | `generateContent` with `google_search` | grounding chunk titles (the source domain), because the URIs are Google redirect links |

Keys are read from `OPENAI_API_KEY`, `PERPLEXITY_API_KEY` and `GEMINI_API_KEY`, sent only in request headers (never URLs), and never included in errors, results or logs. Engines without a key are skipped. Model names and per-call prices come from the panel config because both change often.

## Cost control

`runPanel` refuses to start if `prompts × runs × engines` exceeds `budget.maxCalls` or the estimated cost exceeds `budget.maxUsd`, and re-checks before every call. The CLI shows the plan and sends nothing unless `--yes` is passed. Set a spend limit in each provider's dashboard as well.

## Running it

```sh
cp examples/measurement/panel.example.json my-panel.json   # edit brands, prompts, models, prices
export PERPLEXITY_API_KEY=...                                # and/or OPENAI_API_KEY, GEMINI_API_KEY
node --experimental-strip-types scripts/measure-shelf.mjs my-panel.json        # plan and cost only
node --experimental-strip-types scripts/measure-shelf.mjs my-panel.json --yes  # run; writes outputs/*.json
node --experimental-strip-types --test tests/measurement.test.mjs
```

See the [launch plan](launch-plan.md) for panel sizes that fit the CAD 50/month ceiling.
