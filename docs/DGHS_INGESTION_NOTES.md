# DGHS dengue data: ingestion notes (for after Phase 5 and the UI redesign)

Owner decision (2026-11-27): Dhaka only; the owner holds a DGHS permit; pace requests with a 5–7 minute
pause per 2–3 years of data. **No scraper is built before Phase 5 and the UI redesign.**

## Owner's existing method (2026-11-27)

The owner built the current 2022–2026 series with their own Python web scraper; no PDF parsing is
needed. When this work starts, begin from the owner's script, which already encodes the source and the
case definition, and wrap it with the snapshot record, validation and pacing below. The PDF details in
the next section are background only.

## What DGHS publishes (web lookup 2026-11-27; PDFs not yet opened)

- One press-release PDF per day.
- **27/08/2019 – 03/09/2026:** a flat index page
  `https://dghs.gov.bd/pages/static-pages/dengue-press-release-gxrgtg-6a9eb4cc7a024513d1b8c896`.
  Each link points to `https://dashboard.dghs.gov.bd/osource/images/docs/vpr/YYYYMMDD_dengue_all.pdf`.
  The 2019 start date comes from a summary of the page tail; verify it.
- **04/09/2026 onward:** a paginated listing (10 per page, about 82 entries by 25/11/2026)
  `https://dghs.gov.bd/pages/miscellaneous-infos?filters=%7B%22miscellaneous_info_type%22%3A%226a9cf0471fa8cd87d1f50227%22%7D`.
  These PDFs are on Oracle object storage. The page-2 URL pattern is not yet known.
- The old archive `old.dghs.gov.bd` was unreachable (connection refused).
- The sample PDF (20260903) returned HTTP 502, so the column layout is unverified. Still to confirm: Dhaka
  city hospitals vs Dhaka Division, new admissions, deaths, and Bangla vs English text.

## robots.txt (verbatim essentials)

- `User-agent: *` / `Allow: /` / `Content-Signal: search=yes,ai-train=no,use=reference`. No crawl-delay.
- AI crawlers (ClaudeBot, anthropic-ai, GPTBot, CCBot, ...) are `Disallow: /`. The file says these
  signals are rights reservations under EU Directive 2019/790 Article 4.
- Implication: the ingestion tool runs on the owner's machine under the owner's permit, at a slow pace,
  only to build a forecasting reference dataset, never for AI training. It must not run as, or through,
  an AI crawler. Keep a copy of the permit with the project records.

## Design requirements when built

1. Data-snapshot record per run: source URL, retrieval timestamp, parser version, raw-file SHA-256s,
   parsed-row SHA-256.
2. Validation: daily values sum to the published cumulative totals; no gaps; no duplicate days.
3. **Same definition as the existing 2022–2026 compilation** (Dhaka Division vs Dhaka city hospitals;
   hospitalized cases). Confirm with the owner before merging the series.
4. Daily values aggregated to ISO weeks in the DengueOps canonical format, then validated by the
   existing upload pipeline.
5. Pacing: pause 5–7 minutes after each 2–3 years of releases; obey HTTP errors; no parallel requests.
6. Python network access requires an owner NetGuard approval.
