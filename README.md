# GSai DBA County Filings Scraper

Route 2 of the GSai Scout Data Engine (`ScoutDataEngine-0605.md`).
Scrapes new fictitious business name (DBA / FBN) filings from California
county clerk public indexes.

**Signal:** `county_dba_filing`
**Schedule:** Weekly cron — Monday 6am PT (matches Route 2 in the spec)
**Output:** Apify Dataset → backend ingest via `ACTOR.RUN.SUCCEEDED` webhook
(same pattern as Routes 1, 3–6)

---

## Why this Actor exists

DBA filings catch the contractors no other source sees: sole proprietors who
never form an LLC. "John's Landscaping" files an FBN at the county clerk, not
with the Secretary of State. New filing = brand-new business that needs
customers. No phone or email in the record — enrichment is the backend's job
(deferred per spec open item #3).

---

## Quick start

```bash
# Local
npm install
APIFY_LOCAL_STORAGE_DIR=./storage node src/main.js

# Deploy
apify push
```

Minimal input:

```json
{
    "counties": ["los_angeles"],
    "filingDateAfterDays": 30
}
```

---

## Input

| Field | Type | Default | Notes |
|---|---|---|---|
| `counties` | string[] | `los_angeles, orange, san_diego, sacramento` | Phase 1 set |
| `filingDateAfterDays` | int | `30` | Filing window |
| `maxRecordsPerCounty` | int | `500` | Per-run cap |
| `includeUnverifiedCounties` | bool | `false` | Skip-guard for unverified configs |
| `webhookUrl` | string | — | Optional direct push (batches of 100) |
| `webhookSecret` | string | — | HMAC-SHA256 → `x-gsai-signature` header |
| `customData` | object | `{signal_source: county_dba_filing}` | Merged into every record |
| `proxyConfig` | object | Apify proxy | Datacenter is fine — gov sites |

## Output record

```json
{
    "businessName": "Johns Landscaping",
    "ownerName": "John Smith",
    "address": "123 Main St, Bakersfield, CA 93301",
    "zipCode": "93301",
    "geoZone": "Central Valley",
    "filingDate": "2026-06-04",
    "fbnNumber": "2026-123456",
    "county": "kern",
    "phone": null,
    "email": null,
    "enrichmentPending": true,
    "signal_source": "county_dba_filing",
    "sourceUrl": "https://...",
    "scrapedAt": "2026-06-11T13:00:00.000Z"
}
```

Backend ingest (per project_06-07-2026 build): new `prospecting.ingest-dba`
job in `src/lib/workflow/jobs.ts`, handler in `src/worker/handlers.ts`,
enqueued via `queued_job_logs` from the Apify ACTOR.RUN.SUCCEEDED webhook —
same pattern as `prospecting.run`. Upsert into the existing `Prospect` model.
DBA records have no phone: key on `(business_name, zip_code)` and set an
enrichment-pending flag; the enrichment job resolves phone later.

---

## IMPORTANT — selector verification (one-time, per county)

Every county config in `src/counties/index.js` ships `verified: false`.
County clerk DOMs cannot be guessed; they must be confirmed once against the
live site (~10 min each):

1. Open the county's FBN search portal in a browser.
2. Run a 30-day date-range search manually.
3. In devtools, confirm/correct: `searchUrl`, date inputs, submit button,
   results row selector, the five field selectors, next-page selector.
4. Flip `verified: true`.
5. Run the Actor with that county only. Spot-check 10 records.

Until flipped, the county is skipped at runtime with a warning. This is
intentional — it prevents silent garbage data.

Counties whose portal turns out to be non-searchable by date or paywalled:
do NOT force it. Flag to Gabriel — the fallback is the newspaper
legal-notice route in the Strategy Document §6.

## Resilience

- One county failing never kills the run; remaining counties continue.
- `maxConcurrency: 1` — polite single-page crawling on government sites.
- In-run dedupe on `businessName|zip|filingDate`; cross-run dedupe is the
  backend upsert's job.
- Run summary written to key-value store as `RUN_SUMMARY`
  (per-county counts, cutoff date) — surface in the Source Health admin view.

## Project structure

```
.actor/
    actor.json
    input_schema.json
src/
    main.js              # orchestration, filtering, output
    counties/
        _factory.js      # generic search-portal adapter factory
        index.js         # 10 county configs + registry
    lib/
        normalize.js     # field contract, geo zones, date parsing
        webhook.js       # optional HMAC direct push
Dockerfile
package.json
```

## Env / secrets

None required for the default dataset-only flow. `webhookSecret` only if the
direct-push path is enabled — store it as an Apify secret input, never in code.

---

*GrowthSquadAI — Scout Leeds Data Engine — Route 2 — 06-11-26*
*Questions → Gabriel: skipper@growthsquadai.com*
