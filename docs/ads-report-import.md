# Ads reports: Meta and Google imports

In Reports → Performance & Ads Reports, select Upload Report, choose a CRM client and select the ad platform.

- Meta Ads: upload one Ads Manager export (CSV/TSV/Excel). Existing reports remain compatible.
- Google Ads: choose up to eight exports together, using the same Ads account, currency and reporting period. Export an unsegmented Campaign report if possible, plus Basic Reporting, Search keyword, Search terms, Audiences and Auction insights; additional recognized demographic, device, location and placement breakdowns can also be imported.
- For CSV/TSV exports, a title/date preamble is recognized. Daily column names such as `2026-12-08_Clicks` are expanded into dated records. Excel imports use the selected worksheet for single-file imports and the recommended worksheet for each multi-file workbook.
- Check the preview, source classification, primary overview source and warnings before saving or publishing. One record is created; multi-file imports preserve original source files as a ZIP in the existing private storage bucket.

## Calculation rules
- Templates are independent views of ad delivery and are never added together.
- Overview prefers an unsegmented performance export; keyword/search-term coverage is the labeled fallback if performance is segmented by click type or conversion action. An isolated segmented performance export is accepted with a warning. Audience segments can overlap and do not produce combined totals.
- Rates and unit costs derive from underlying additive totals rather than averaging row-level ratios. Missing metrics are unavailable rather than fabricated; auction percentage thresholds remain exact source strings.
- Daily chart is available only when source rows contain dates. Account-level scope is not inferred from a segmented export.
- Google conversions are reported conversions (including fractional attribution), not assumed to be leads or purchases. Meta dashboard retains existing definitions.

## Checks
Run `node --test tests/google-ads-import.test.cjs` with Node 24 for CSV/TSV ingest, daily pivots, separate template scopes, currency/period checks, Meta compatibility and original ZIP structure. For a release, additionally verify Excel imports, authorization, publishing/downloads, responsive layout and dark/light themes against the configured staging deployment.
