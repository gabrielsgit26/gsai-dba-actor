/**
 * Normalization helpers.
 * Output contract matches the scout_leads ingest fields in ScoutDataEngine-0605.md:
 *   businessName, ownerName, address, zipCode, filingDate, county, geoZone
 *
 * NOTE: DBA filings contain NO phone/email. Per the spec (open item #3),
 * enrichment is deferred — the backend ingests these as enrichment-pending.
 */

const ZIP_RE = /\b(\d{5})(?:-\d{4})?\b/;

export function cleanText(s) {
    if (!s) return null;
    const t = String(s).replace(/\s+/g, ' ').trim();
    return t.length ? t : null;
}

export function extractZip(address) {
    if (!address) return null;
    const m = String(address).match(ZIP_RE);
    return m ? m[1] : null;
}

/** Parse common county-clerk date formats → ISO yyyy-mm-dd (or null). */
export function parseFilingDate(raw) {
    if (!raw) return null;
    const t = String(raw).trim();

    // mm/dd/yyyy or m/d/yy
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) {
        let [, mo, d, y] = m;
        if (y.length === 2) y = `20${y}`;
        return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    // yyyy-mm-dd
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;

    const dt = new Date(t);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
    return null;
}

/** ZIP → geo zone. Identical to the function in ScoutDataEngine-0605.md. */
export function getGeoZone(zip) {
    const z = parseInt(zip, 10);
    if (Number.isNaN(z)) return 'California - Unknown';
    if (z >= 90000 && z <= 91699) return 'Los Angeles Metro';
    if (z >= 92600 && z <= 92899) return 'Orange County';
    if (z >= 91900 && z <= 92199) return 'San Diego County';
    if (z >= 91700 && z <= 92599) return 'Inland Empire';
    if ((z >= 94000 && z <= 94999) || (z >= 95000 && z <= 95199)) return 'Bay Area';
    if (z >= 95600 && z <= 95899) return 'Sacramento Valley';
    if ((z >= 93200 && z <= 93399) || (z >= 93600 && z <= 93899) || (z >= 95200 && z <= 95399)) return 'Central Valley';
    if ((z >= 93400 && z <= 93599) || (z >= 93900 && z <= 93999)) return 'Central Coast';
    if ((z >= 95060 && z <= 95077) || z === 95019) return 'Santa Cruz Area';
    if (z >= 94500 && z <= 94599) return 'North Bay / Napa';
    return 'California - Other';
}

/**
 * Normalize a raw adapter record into the GSai contract.
 * Returns null if the record is unusable (no business name).
 */
export function normalizeRecord(raw, countyKey, signalSource) {
    const businessName = cleanText(raw.businessName);
    if (!businessName) return null;

    const address = cleanText(raw.address);
    const zipCode = cleanText(raw.zipCode) ?? extractZip(address);

    return {
        businessName,
        ownerName: cleanText(raw.ownerName),
        address,
        zipCode,
        geoZone: getGeoZone(zipCode),
        filingDate: parseFilingDate(raw.filingDate),
        fbnNumber: cleanText(raw.fbnNumber),
        county: countyKey,
        sourceUrl: cleanText(raw.sourceUrl),
        // Contract flags for the backend ingest handler:
        phone: null,
        email: null,
        enrichmentPending: true,
        signal_source: signalSource,
        scrapedAt: new Date().toISOString(),
    };
}

/** In-run dedupe key. Cross-run dedupe is the backend upsert's job. */
export function dedupeKey(record) {
    return [
        (record.businessName ?? '').toLowerCase(),
        record.zipCode ?? '',
        record.filingDate ?? '',
    ].join('|');
}
