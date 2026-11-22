import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { voiceConciergeCampaign as campaign, formatCampaignMetric } from "../lib/published-campaign.ts";

test("campaign display preserves missing measurements rather than substituting zero", () => {
  assert.equal(formatCampaignMetric(null), "Not available");
  assert.equal(formatCampaignMetric(0), "0");
  assert.equal(campaign.metrics.find(m => m.label === "Views").value, null);
  assert.equal(campaign.metrics.find(m => m.label === "Viewers").value, null);
});

test("external experiment matches evidence and cannot be treated as product execution", async () => {
  const evidence = JSON.parse(await readFile(new URL("../docs/campaigns/voice-concierge-promotion/evidence.json", import.meta.url), "utf8"));
  assert.equal(campaign.executionMode, "external_manual");
  assert.equal(campaign.executionMode, evidence.executionMode);
  assert.equal(campaign.executedByCitemotive, false);
  assert.equal(evidence.executedByCitemotive, false);
  assert.equal(campaign.satisfiesProductDemo, false);
  assert.equal(evidence.satisfiesProductDemo, false);
  assert.equal(campaign.postUrl, evidence.postUrl);
  assert.equal(campaign.publisherUrl, evidence.publisher);
  assert.equal(campaign.publishedAtUtc, evidence.publishedAtUtc);
  assert.equal(campaign.caption, evidence.publishedText);
  assert.equal(campaign.observedAtUtc, evidence.observations[0].observedAtUtc);
  for (const metric of campaign.metrics) assert.equal(metric.value, evidence.observations[0].metrics[metric.label]);
  assert.equal(evidence.productInspection.realCallsTested, false);
});
