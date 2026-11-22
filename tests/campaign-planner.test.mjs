import { test } from "node:test";
import assert from "node:assert/strict";
import { briefSchema, examples, generatePlan, reviseAsset, reviewAsset, exportPlan, planMarkdown, campaignLink } from "../lib/campaign-planner.ts";

test("product and artist campaign templates use their own supplied brief", () => {
  const product = generatePlan(examples.product), artist = generatePlan(examples.person);
  assert.equal(product.assets.length, 10); assert.equal(artist.assets.length, 7);
  assert.ok(artist.assets.every(a => a.body.includes("Maya Rivers") || a.body.includes(examples.person.announcement)));
  assert.ok(!JSON.stringify(artist).includes("FlowLedger"));
  assert.deepEqual(product.assets.slice(0, 3).map(a => a.date), ["2026-09-28", "2026-10-01", "2026-10-04"]);
  assert.ok(product.assets.every(a => !a.reviewed && a.revision === 1));
});
test("brief validation rejects unsafe URLs, invalid dates, missing fields and duplicate channels", () => {
  for (const url of ["javascript:alert(1)", "http://example.com", "https://user:secret@example.com", "not a url"]) assert.equal(briefSchema.safeParse({ ...examples.product, url }).success, false);
  for (const startDate of ["2026-02-30", "", "2026-9-1", "9999-12-31"]) assert.equal(briefSchema.safeParse({ ...examples.product, startDate }).success, false);
  for (const patch of [{ name: " " }, { facts: "\n" }, { sources: "" }, { channels: [] }, { channels: ["email", "email"] }, { invented: true }]) assert.equal(briefSchema.safeParse({ ...examples.product, ...patch }).success, false);
});
test("campaign links preserve destination parameters and replace tracking values without fragments", () => {
  const url = new URL(campaignLink({ ...examples.product, url: "https://example.com/demo?offer=launch&utm_source=old#secret" }, "email", "email-1"));
  assert.equal(url.searchParams.get("offer"), "launch"); assert.equal(url.searchParams.get("utm_source"), "email");
  assert.equal(url.searchParams.get("utm_medium"), "email"); assert.equal(url.searchParams.get("utm_content"), "email-1"); assert.equal(url.hash, "");
});
test("review requires a valid date, copy and all checks; edits invalidate it", () => {
  const draft = generatePlan(examples.product).assets[0]; assert.throws(() => reviewAsset(draft));
  const checked = { ...draft, checks: { facts: true, rights: true, disclosure: true } };
  assert.throws(() => reviewAsset({ ...checked, date: "2026-02-30" })); assert.throws(() => reviewAsset({ ...checked, body: " " }));
  const reviewed = reviewAsset(checked); assert.equal(reviewed.reviewed, true);
  assert.equal(reviseAsset(reviewed, { body: reviewed.body }), reviewed);
  for (const patch of [{ body: "Revised factual draft" }, { date: "2026-10-05" }]) {
    const edited = reviseAsset(reviewed, patch); assert.equal(edited.reviewed, false); assert.equal(edited.revision, 2);
    assert.deepEqual(edited.checks, { facts: false, rights: false, disclosure: false });
  }
});
test("exports include current revisions, evidence notes and explicit non-publication boundaries", () => {
  const plan = generatePlan(examples.product); plan.assets[0] = reviseAsset(plan.assets[0], { body: "Edited message" });
  const json = JSON.parse(JSON.stringify(exportPlan(plan))), markdown = planMarkdown(plan);
  assert.equal(json.assets[0].body, "Edited message"); assert.equal(json.assets[0].revision, 2);
  for (const text of ["Edited message", "Revision: 2", examples.product.sources, "not scheduled", "Nothing has been sent", "This pack grants no permission"]) assert.ok(markdown.includes(text), text);
});
