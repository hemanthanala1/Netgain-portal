# Ad Report Analyzer verification

Open Reports → Performance → Analyze ad report. Select the client and platform, upload an export and check its detected dates and currency. A single successful import opens the source report. Batch imports stay in the report list. Open a row to analyze that file. The Analyzer shows one source worksheet at a time. Overview and the other existing tabs cover the client's reconciled sources.

## What changed

| Check | Earlier behavior | Analyzer behavior |
| --- | --- | --- |
| Mapping | Inline platform rules and a separate Reports filter | The uploader, filter, import and header checks use the network definitions in `lib/ads/unified/platforms.json`. Apply the configuration migration before adding another network. |
| Validation | A selected network could override contradictory headers | Reject contradictory header signatures or explicit source labels. Require campaign, spend and a delivery or outcome measure for campaign files. If headers are shared and ambiguous, use the selected platform. Supplementary reports such as auction insights stay in the combined views. |
| Dates and currency | Some source settings required manual review | Prefer reporting start and end, then daily dates or the report preamble. Request missing or ambiguous information during upload. A single analyzed worksheet requires one platform and currency. |
| Scope and access | Downloads combined eligible files | The analyzed workbook uses the selected original. Recheck its authorization and fingerprint on download. The client portal requires a published source. |
| Objective | Reach results could obscure leads | Use direct outcome columns when available. Otherwise isolate the result type, preferring leads or conversions. Rank the primary campaign by outcome volume, breaking ties by spend. Reach sums source rows as in the SIT template and may include repeat viewers. |
| Dashboard | Generic delivery summaries | Spend, results, blended cost and CTR share one calculation with the workbook. Campaign bars, cost-ranked ad sets, campaign-specific age and gender bars and a sortable ad table use that same model. |
| Findings | General performance observations | Rank outcome volume and cost separately. Ignore awareness when flagging inefficient ad sets. Use at least 1% of account spend for the high-cost ranking and report the largest positive zero-result spend separately. Compare demographics within the primary campaign. Show the top two creatives and individual shares. |
| Excel | A combined workbook with static summaries | Download Analyzed Report produces live source-based formulas, objective-specific SUMIFS, guarded rates, formatted totals and a final Raw Data sheet. Combined Excel remains a separate export. |

## Reference and regression checks

The two SIT references have different layouts. The shorter period omits gender and its creative context column. Keep the summary metrics in B6:B13 and use the free B14 cell for blended cost. Append CPC where the original detail layouts omitted it. Rank helpers are hidden. Headers are frozen at the top of the table. Rates are stored as fractions with a percentage format. Detail rows and groups are established on export. Re-export after adding a new campaign, dimension, reporting period or objective.

Run `node --test tests/ads-*.test.cjs` on Node 24 with project dependencies. The build runs the analyzer parity suite automatically. For private regression checks set `SIT_FIXTURES` to a directory containing the July–August and August Raw Data sheets as `raw0.xlsx` and `raw1.xlsx`. Set `ADS_FIXTURES` to the five original campaign exports for the integration suite. Keep source files out of version control.

| Check | Verification |
| --- | --- |
| Two SIT periods | Compared sheet order, row counts, all raw values, computed totals and findings for 624 and 217 detail rows. |
| Other networks | Parsed the original Google keyword CSV and reordered Google and LinkedIn fixtures. Tested numeric currencies, zero and fractional conversions. |
| Invalid and optional input | Tested mismatches, missing required fields, nonnumeric spend, empty files and omitted optional breakdowns. |
| Spreadsheet recalculation | Recalculated in LibreOffice. On copies increased the first detail spend by 101.25 and its leads by 7. Checked changes on every dependent sheet, ratios, findings and formula errors. |
| Format and size | Checked frozen panes, distinct tab colors, borders, guarded rates, numeric formats and a 650-row synthetic import. |
| Permissions | Exercised the actual handler with storage and session doubles. Tested source isolation, unpublished files and cross-client denial. |

For release sign-off, test an authenticated upload on desktop and mobile, check chart wrapping, change the audience campaign, sort each ad column, and open the returned workbook in desktop Excel. These browser and native Excel checks are separate from the automated tests.
