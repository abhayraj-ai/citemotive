# Voice Concierge — real promotion campaign

Status: **published externally by the assistant; not executed by Citemotive; product demo incomplete**.

The founder clarified: “But this is done by you. It should have been done by citemotive”. This is the governing acceptance boundary. The publication below is a real external manual experiment, not evidence that the application can run campaigns. See [product execution acceptance](../../architecture/campaign-execution-acceptance.md).

## Actual external publication — 2026-09-24

The assistant used the authorized @todolucknow Instagram composer directly, not a Citemotive connector. Instagram confirmed publication; the post image, caption and timestamp were read back at [the native post](https://www.instagram.com/p/DdrGcjTkYdw/). Published at 14:28:48 UTC (10:28:48 Toronto). The exact caption is in [instagram-post.md](instagram-post.md); machine-readable provenance is in [evidence.json](evidence.json).

Native insights were manually read by 14:30:12 UTC: likes, comments, saves and shares each 0; views and viewers displayed `--` (unavailable, not zero). This early snapshot establishes neither audience reach nor business outcomes. No LinkedIn, Facebook cross-post, DMs, profile edits or paid boost were used. Citemotive collected none of these data itself. The local `/demo/campaign` page is an explicitly labelled external-experiment record, not a completed product demo or a hosted launch.

The founder supplied https://ai-calling-agent-snowy.vercel.app/ and instructed “Use this product.” This replaces the earlier Citemotive self-promotion assumption. Existing Citemotive draft assets are retained as history, not the active campaign. The objective remains an actual promotion followed by an evidence-backed website demo.

## Product and destination inspection — 2026-09-24

The web text reader could not access the URL. A real browser successfully opened the landing page, followed its “Try it free” control into `/app`, opened the sign-in modal, and inspected `/pricing`. No name, email, phone number or task was entered; no account was created and no calls or payments were initiated. Browser error inspection reported no page errors in this sampled journey.

| Finding | Direct source | Campaign consequence |
| --- | --- | --- |
| Product is branded Voice Concierge | Live homepage and dashboard | Use this name, not the Vercel project slug |
| Positioning is a personal concierge for errands, not an outbound sales tool | Homepage FAQ and use cases | Do not market it as a mass-calling or sales-autodialer platform |
| Interface exposes Intake, Approve, Calls and Results stages | Live `/app` page | A screenshot can demonstrate the interface; it is not proof that calling works |
| Sign-in modal offers Google or email and a sign-up link | Opened sign-in modal | Account entry UI exists; authentication completion was not tested |
| Site advertises approval gates, AI disclosure, transcripts and structured results | Homepage and dashboard | Describe the intended workflow; do not assert independently verified live-call reliability |
| Pricing page advertises limited evaluation and paid plans | Live `/pricing` page | Do not advertise unlimited free calls; omit prices and currency from this initial post because billing/entitlement were not tested |

Claims omitted from promotion: under-30-second performance, 100% disclosure, 94% confidence, “compliance baked in,” guaranteed appointment booking, quantified time savings, verified call quality, paying customers and increased reach. These claims were not established by this review. The illustrative homepage call cards and venue outcomes are not campaign evidence.

## Prepared campaign

- Subject: the founder-selected Voice Concierge product.
- Audience hypothesis: people who regularly coordinate small lists of calls for personal errands or events. The founder's Toronto location does not establish the product's supported calling countries or audience geography.
- Message: explore an approval-first approach to phone errands; inspect the current product before relying on it.
- Format: one organic Instagram post through @todolucknow plus a real screenshot of the empty intake console. LinkedIn is explicitly excluded. Earlier generic copy is retained only as an unpublished historical draft.
- CTA: visit the live product and describe an errand the reader would want help with. No request to upload private contacts or health information.
- Spend: no paid boost, purchased placement, outbound phone call or paid service activated.
- Assets: `instagram-post.md`, `voice-concierge-console.png`, `evidence.json`. `launch-post.md` is superseded.

The screenshot shows the actual UI with no tasks, not completed customer calls or performance data. Its example first-name placeholder is part of the public interface, not an entered user identity. No generated image is presented as a real product screenshot.

## Publication and evidence boundary

The founder explicitly authorized @todolucknow and its signed-in identity was verified. That authorization is not an application account connection, OAuth grant or installed publishing connector. No inference from a matching personal name is permitted. If future application publication times out, reconcile the native account before retrying to avoid duplicates.

After actual publication, save the final text, selected channel/account, native post URL, timestamp, attachment hash and read-back evidence. Observe replies and native analytics from that exact post; keep absent data null, not zero. The earlier campaign's principle of separate publication evidence and performance evidence still applies. UTM parameters label the destination URL; they do not themselves collect clicks or prove attribution. No target-site analytics access has been established.

Retain external/manual provenance in every website record and distinguish it prominently from product execution. A real post alone does not satisfy the requested demonstration. Do not expose commenters' personal information or quote them publicly without permission.

## Remaining product work

Implement durable campaigns and exact-revision review behind authenticated membership; connect the authorized account through a supported distribution integration; execute publication and retrieve receipts/metrics through Citemotive. Verify provider setup and account permissions before live execution. A logged-in development browser does not provide a production credential. Do not repost this existing creative merely to manufacture a product receipt, and do not mark the goal complete from manual activity.
