/**
 * GSai DBA County Filings Actor
 * Route 2 of the Scout Data Engine — county fictitious business name (FBN/DBA) filings.
 *
 * Signal: county_dba_filing
 * Spec:   ScoutDataEngine-0605.md (Route 2)
 *
 * Flow:
 *   1. Read input (counties, filing window, limits)
 *   2. For each enabled county, run its adapter (Playwright search of the
 *      county clerk public FBN index)
 *   3. Normalize + filter records (filing date window, zip, dedupe)
 *   4. Push to the run Dataset (consumed by backend via the existing
 *      ACTOR.RUN.SUCCEEDED webhook pattern — same as Routes 1, 3-6)
 *   5. Optionally POST records directly to a backend webhook (off by default)
 */

import { Actor, log } from 'apify';
import { PlaywrightCrawler, ProxyConfiguration } from 'crawlee';
import { COUNTY_REGISTRY } from './counties/index.js';
import { normalizeRecord, dedupeKey } from './lib/normalize.js';
import { postBatchToWebhook } from './lib/webhook.js';

await Actor.init();

const input = (await Actor.getInput()) ?? {};
const {
    counties = ['los_angeles', 'orange', 'san_diego', 'sacramento'],
    filingDateAfterDays = 30,
    maxRecordsPerCounty = 500,
    includeUnverifiedCounties = false,
    webhookUrl = null,
    webhookSecret = null,
    customData = {},
    proxyConfig = { useApifyProxy: true },
} = input;

const signalSource = 'county_dba_filing';
const cutoffDate = new Date();
cutoffDate.setDate(cutoffDate.getDate() - filingDateAfterDays);

log.info('GSai DBA Actor starting', {
    counties,
    filingDateAfterDays,
    cutoff: cutoffDate.toISOString().slice(0, 10),
    maxRecordsPerCounty,
});

// ---------------------------------------------------------------------------
// Resolve county adapters
// ---------------------------------------------------------------------------
const selected = [];
for (const key of counties) {
    const adapter = COUNTY_REGISTRY[key];
    if (!adapter) {
        log.warning(`Unknown county key "${key}" — skipped. Valid keys: ${Object.keys(COUNTY_REGISTRY).join(', ')}`);
        continue;
    }
    if (!adapter.verified && !includeUnverifiedCounties) {
        log.warning(`County "${key}" selectors not yet verified against live site — skipped. ` +
            `Set includeUnverifiedCountries=true to attempt anyway, or verify selectors in src/counties/${key}.js`);
        continue;
    }
    selected.push({ key, adapter });
}

if (selected.length === 0) {
    log.error('No runnable counties selected. Exiting.');
    await Actor.exit({ exitCode: 1 });
}

// ---------------------------------------------------------------------------
// Shared state
// ---------------------------------------------------------------------------
const seen = new Set();          // in-run dedupe: businessName|zip|filingDate
const perCountyCounts = {};      // stats for the run summary
const collected = [];            // records for optional direct webhook push

async function pushRecord(raw, countyKey) {
    const record = normalizeRecord(raw, countyKey, signalSource);
    if (!record) return false;

    // Filing window filter
    if (record.filingDate) {
        const fd = new Date(record.filingDate);
        if (!Number.isNaN(fd.getTime()) && fd < cutoffDate) return false;
    }

    // In-run dedupe (cross-run dedupe happens in the backend upsert —
    // ON CONFLICT pattern in ScoutDataEngine-0605)
    const key = dedupeKey(record);
    if (seen.has(key)) return false;
    seen.add(key);

    // Per-county cap
    perCountyCounts[countyKey] = (perCountyCounts[countyKey] ?? 0);
    if (perCountyCounts[countyKey] >= maxRecordsPerCounty) return false;
    perCountyCounts[countyKey] += 1;

    const out = { ...record, ...customData, signal_source: signalSource };
    await Actor.pushData(out);
    collected.push(out);
    return true;
}

// ---------------------------------------------------------------------------
// Crawl
// ---------------------------------------------------------------------------
const proxyConfiguration = proxyConfig?.useApifyProxy
    ? await Actor.createProxyConfiguration(proxyConfig)
    : undefined;

for (const { key, adapter } of selected) {
    log.info(`--- County: ${adapter.label} (${key}) ---`);

    const crawler = new PlaywrightCrawler({
        proxyConfiguration,
        maxConcurrency: 1,                 // county clerk sites: be polite, one page at a time
        maxRequestRetries: 2,
        navigationTimeoutSecs: 90,
        requestHandlerTimeoutSecs: 300,
        launchContext: { launchOptions: { headless: true } },
        requestHandler: async (ctx) => {
            await adapter.handlePage(ctx, {
                pushRecord: (raw) => pushRecord(raw, key),
                cutoffDate,
                maxRecords: maxRecordsPerCounty,
                log,
            });
        },
        failedRequestHandler: async ({ request }, err) => {
            log.error(`[${key}] request failed permanently: ${request.url} — ${err?.message}`);
        },
    });

    try {
        await crawler.run(adapter.startRequests({ cutoffDate }));
        log.info(`[${key}] done — ${perCountyCounts[key] ?? 0} records`);
    } catch (err) {
        // One county failing must never kill the run — other counties continue.
        log.exception(err, `[${key}] adapter crashed — continuing with remaining counties`);
    }
}

// ---------------------------------------------------------------------------
// Optional direct webhook push (default OFF — backend pulls dataset via
// the standard ACTOR.RUN.SUCCEEDED webhook, same as the other 5 routes)
// ---------------------------------------------------------------------------
if (webhookUrl && collected.length > 0) {
    await postBatchToWebhook({ webhookUrl, webhookSecret, records: collected, log });
}

// ---------------------------------------------------------------------------
// Run summary
// ---------------------------------------------------------------------------
const total = Object.values(perCountyCounts).reduce((a, b) => a + b, 0);
await Actor.setValue('RUN_SUMMARY', {
    signal_source: signalSource,
    cutoff_date: cutoffDate.toISOString().slice(0, 10),
    counties_run: selected.map((s) => s.key),
    per_county: perCountyCounts,
    total_records: total,
    finished_at: new Date().toISOString(),
});
log.info(`Run complete — ${total} DBA records pushed`, perCountyCounts);

await Actor.exit();
