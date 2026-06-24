/**
 * Optional direct webhook push.
 * Default path is dataset-only (backend pulls via ACTOR.RUN.SUCCEEDED webhook,
 * identical to Routes 1, 3-6). This exists for environments where Fujita
 * prefers push over pull.
 *
 * Auth: HMAC-SHA256 of the raw body using webhookSecret, sent in
 * `x-gsai-signature` — same verification pattern as the other webhook handlers.
 */

import crypto from 'node:crypto';

const BATCH_SIZE = 100;

export async function postBatchToWebhook({ webhookUrl, webhookSecret, records, log }) {
    for (let i = 0; i < records.length; i += BATCH_SIZE) {
        const batch = records.slice(i, i + BATCH_SIZE);
        const body = JSON.stringify({
            signal_source: 'county_dba_filing',
            count: batch.length,
            records: batch,
        });

        const headers = { 'content-type': 'application/json' };
        if (webhookSecret) {
            headers['x-gsai-signature'] = crypto
                .createHmac('sha256', webhookSecret)
                .update(body)
                .digest('hex');
        }

        try {
            const res = await fetch(webhookUrl, { method: 'POST', headers, body });
            if (!res.ok) {
                log.error(`Webhook batch ${i / BATCH_SIZE + 1} failed: HTTP ${res.status}`);
            } else {
                log.info(`Webhook batch ${i / BATCH_SIZE + 1} delivered (${batch.length} records)`);
            }
        } catch (err) {
            log.error(`Webhook batch ${i / BATCH_SIZE + 1} error: ${err.message}`);
        }
    }
}
