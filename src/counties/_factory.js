/**
 * Generic adapter factory for county clerk FBN/DBA search portals.
 *
 * Most CA county FBN indexes follow the same shape:
 *   search page → date-range (or recent-filings) query → results table →
 *   optional detail page per filing.
 *
 * Each county supplies a config object; this factory turns it into an adapter.
 * Configs carry `verified: false` until the selectors have been confirmed
 * against the live site ONCE (5-15 min per county in browser devtools).
 * Unverified counties are skipped by default at runtime.
 *
 * WHY config-driven instead of hardcoded scraping logic per county:
 *   - County sites change; fixing a config beats fixing code.
 *   - The rejected third-party code doc (June 5) hardcoded fictional
 *     selectors/URLs. This design makes verification an explicit step
 *     instead of an assumption.
 */

function fmtDate(d, pattern) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    if (pattern === 'mm/dd/yyyy') return `${mm}/${dd}/${yyyy}`;
    if (pattern === 'yyyy-mm-dd') return `${yyyy}-${mm}-${dd}`;
    return `${mm}/${dd}/${yyyy}`;
}

export function makeSearchPortalAdapter(config) {
    const {
        key,
        label,
        verified = false,
        searchUrl,
        dateFormat = 'mm/dd/yyyy',
        selectors: sel,
        // Optional hooks for counties that deviate from the standard shape:
        beforeSearch = null,   // async ({ page }) — e.g. dismiss cookie banner
        extractRows = null,    // async ({ page }) => raw[] — full custom extraction
        paginate = null,       // async ({ page }) => boolean — clicked next page?
        maxPages = 10,
    } = config;

    return {
        key,
        label,
        verified,

        startRequests({ cutoffDate }) {
            return [{
                url: searchUrl,
                userData: { county: key, cutoff: cutoffDate.toISOString() },
            }];
        },

        async handlePage({ page, request }, { pushRecord, cutoffDate, maxRecords, log }) {
            log.info(`[${key}] loaded ${request.url}`);

            if (beforeSearch) await beforeSearch({ page, log });

            // ---- Fill the search form ------------------------------------
            if (sel?.dateFrom) {
                await page.fill(sel.dateFrom, fmtDate(cutoffDate, dateFormat));
            }
            if (sel?.dateTo) {
                await page.fill(sel.dateTo, fmtDate(new Date(), dateFormat));
            }
            if (sel?.submit) {
                await Promise.all([
                    page.waitForLoadState('networkidle').catch(() => {}),
                    page.click(sel.submit),
                ]);
            }
            if (sel?.resultsReady) {
                await page.waitForSelector(sel.resultsReady, { timeout: 60_000 });
            }

            // ---- Extract result rows, page by page -----------------------
            let pageNum = 1;
            let pushed = 0;

            while (pageNum <= maxPages && pushed < maxRecords) {
                let rows;
                if (extractRows) {
                    rows = await extractRows({ page, log });
                } else {
                    rows = await page.$$eval(sel.row, (els, map) => els.map((el) => {
                        const pick = (s) => {
                            if (!s) return null;
                            const n = el.querySelector(s);
                            return n ? n.textContent : null;
                        };
                        return {
                            businessName: pick(map.businessName),
                            ownerName: pick(map.ownerName),
                            address: pick(map.address),
                            filingDate: pick(map.filingDate),
                            fbnNumber: pick(map.fbnNumber),
                        };
                    }), sel.fields);
                }

                for (const raw of rows) {
                    raw.sourceUrl = page.url();
                    const ok = await pushRecord(raw);
                    if (ok) pushed += 1;
                    if (pushed >= maxRecords) break;
                }
                log.info(`[${key}] page ${pageNum}: ${rows.length} rows, ${pushed} kept so far`);

                // ---- Next page -------------------------------------------
                if (pushed >= maxRecords) break;
                let advanced = false;
                if (paginate) {
                    advanced = await paginate({ page });
                } else if (sel?.nextPage) {
                    const next = await page.$(sel.nextPage);
                    if (next) {
                        await Promise.all([
                            page.waitForLoadState('networkidle').catch(() => {}),
                            next.click(),
                        ]);
                        advanced = true;
                    }
                }
                if (!advanced) break;
                pageNum += 1;
            }
        },
    };
}
