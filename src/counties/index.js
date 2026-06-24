/**
 * County registry — the 10 priority California counties from
 * ScoutDataEngine-0605.md, Route 2.
 *
 * VERIFICATION PROTOCOL (one-time, per county, ~10 min):
 *   1. Open the county FBN search portal in a browser.
 *   2. Run a date-range search for the last 30 days.
 *   3. Confirm/correct: searchUrl, dateFrom/dateTo/submit selectors,
 *      results row selector, field selectors.
 *   4. Flip `verified: true`.
 *   5. Run the Actor with that county only and spot-check 10 records.
 *
 * Selectors below are STARTING POINTS based on the portal structures —
 * they MUST be confirmed against the live DOM before flipping verified.
 * Unverified counties are skipped at runtime unless
 * includeUnverifiedCounties=true.
 *
 * Counties whose FBN index is NOT searchable online by date (or sits behind
 * a paid records portal) are marked strategy: 'fallback' — for those, the
 * fallback is the LegalNotice/newspaper publication route described in the
 * Strategy Document §6.
 */

import { makeSearchPortalAdapter } from './_factory.js';

const COUNTIES = [
    // ---- Phase 1 — largest filing volume, public online indexes ----------
    {
        key: 'los_angeles',
        label: 'Los Angeles County',
        verified: false, // flip after live selector check
        searchUrl: 'https://rrcc.lavote.gov/FBN/Search', // VERIFY — LA RR/CC FBN search
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input[name="FilingDateFrom"]',     // VERIFY
            dateTo: 'input[name="FilingDateTo"]',         // VERIFY
            submit: 'button[type="submit"]',              // VERIFY
            resultsReady: 'table.results, .search-results', // VERIFY
            row: 'table.results tbody tr',                // VERIFY
            fields: {
                businessName: 'td:nth-child(1)',          // VERIFY
                ownerName: 'td:nth-child(2)',             // VERIFY
                address: 'td:nth-child(3)',               // VERIFY
                filingDate: 'td:nth-child(4)',            // VERIFY
                fbnNumber: 'td:nth-child(5)',             // VERIFY
            },
            nextPage: 'a[rel="next"], .pagination .next a', // VERIFY
        },
    },
    {
        key: 'orange',
        label: 'Orange County',
        verified: false,
        searchUrl: 'https://cr.ocgov.com/recorderworks/', // VERIFY — OC RecorderWorks FBN search
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom',                   // VERIFY
            dateTo: 'input#dateTo',                       // VERIFY
            submit: 'input[type="submit"], button#search', // VERIFY
            resultsReady: 'table#results',                // VERIFY
            row: 'table#results tbody tr',                // VERIFY
            fields: {
                businessName: 'td:nth-child(2)',          // VERIFY
                ownerName: 'td:nth-child(3)',             // VERIFY
                address: 'td:nth-child(4)',               // VERIFY
                filingDate: 'td:nth-child(1)',            // VERIFY
                fbnNumber: 'td:nth-child(5)',             // VERIFY
            },
            nextPage: '.pager a.next',                    // VERIFY
        },
    },
    {
        key: 'san_diego',
        label: 'San Diego County',
        verified: false,
        searchUrl: 'https://arcc.sdcounty.ca.gov/Pages/fbn-search.aspx', // VERIFY — ARCC FBN search
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#fromDate',                   // VERIFY
            dateTo: 'input#toDate',                       // VERIFY
            submit: 'button#btnSearch',                   // VERIFY
            resultsReady: '#searchResults table',         // VERIFY
            row: '#searchResults table tbody tr',         // VERIFY
            fields: {
                businessName: 'td:nth-child(1)',          // VERIFY
                ownerName: 'td:nth-child(2)',             // VERIFY
                address: 'td:nth-child(3)',               // VERIFY
                filingDate: 'td:nth-child(4)',            // VERIFY
                fbnNumber: 'td:nth-child(5)',             // VERIFY
            },
            nextPage: 'a#nextPage',                       // VERIFY
        },
    },
    {
        key: 'sacramento',
        label: 'Sacramento County',
        verified: false,
        searchUrl: 'https://ccr.saccounty.gov/Pages/FBNSearch.aspx', // VERIFY — Sac Clerk/Recorder FBN
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#txtDateFrom',                // VERIFY
            dateTo: 'input#txtDateTo',                    // VERIFY
            submit: 'input#btnSearch',                    // VERIFY
            resultsReady: 'table#gvResults',              // VERIFY
            row: 'table#gvResults tbody tr',              // VERIFY
            fields: {
                businessName: 'td:nth-child(1)',          // VERIFY
                ownerName: 'td:nth-child(2)',             // VERIFY
                address: 'td:nth-child(3)',               // VERIFY
                filingDate: 'td:nth-child(4)',            // VERIFY
                fbnNumber: 'td:nth-child(5)',             // VERIFY
            },
            nextPage: 'a.next',                           // VERIFY
        },
    },

    // ---- Phase 2 — verify and enable after Phase 1 is producing ----------
    {
        key: 'riverside',
        label: 'Riverside County',
        verified: false,
        searchUrl: 'https://acrweb.rivcoacr.org/FBN/Search', // VERIFY
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
    {
        key: 'san_bernardino',
        label: 'San Bernardino County',
        verified: false,
        searchUrl: 'https://arc.sbcounty.gov/recorder/fbn-search/', // VERIFY
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
    {
        key: 'fresno',
        label: 'Fresno County',
        verified: false,
        searchUrl: 'https://www.co.fresno.ca.us/departments/county-clerk-registrar-of-voters/fictitious-business-names', // VERIFY
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
    {
        key: 'kern',
        label: 'Kern County',
        verified: false,
        searchUrl: 'https://recorderonline.co.kern.ca.us/', // VERIFY — FBN section
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
    {
        key: 'santa_clara',
        label: 'Santa Clara County',
        verified: false,
        searchUrl: 'https://efbn.sccgov.org/search', // VERIFY — SCC e-FBN portal
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
    {
        key: 'alameda',
        label: 'Alameda County',
        verified: false,
        searchUrl: 'https://crs.acgov.org/fbn/search', // VERIFY — Alameda Clerk-Recorder
        dateFormat: 'mm/dd/yyyy',
        selectors: {
            dateFrom: 'input#dateFrom', dateTo: 'input#dateTo', submit: 'button[type="submit"]', // VERIFY all
            resultsReady: 'table', row: 'table tbody tr',
            fields: { businessName: 'td:nth-child(1)', ownerName: 'td:nth-child(2)', address: 'td:nth-child(3)', filingDate: 'td:nth-child(4)', fbnNumber: 'td:nth-child(5)' },
            nextPage: 'a.next',
        },
    },
];

export const COUNTY_REGISTRY = Object.fromEntries(
    COUNTIES.map((c) => [c.key, makeSearchPortalAdapter(c)]),
);
