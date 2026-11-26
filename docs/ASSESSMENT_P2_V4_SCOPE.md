# Assessment p2-v4 scope record

Requested scope authorization, 2026-10-17:

> Extend assessment scope from synthetic benchmark to real DGHS surveillance (Dhaka Division, 2022-2026); fold, candidate and comparison policies unchanged; approximated values remain prohibited; decisions/forecasting not enabled.

The current assessment policy is p2-v4. Its p2-v3 predecessor is archived byte-for-byte as `config/deployments/dhaka_south/assessment_policy_p2-v3.json`, with canonical policy SHA-256 `16856b96ea22f378fd619e0485ce3448c7d676250b9025625d2551724f05f1e7`.

This record documents the requested software scope extension. It supplies no empirical validation, institutional approval, forecast authorization, or formula evidence. Decision, lifecycle, approved-forecast, monitoring, degradation, quick-forecast and outcome policy authorities remain pinned to their existing synthetic scope.

The machine-readable record is `config/deployments/dhaka_south/assessment_scope_evidence.json`, using the existing evidence-registry schema. It is an assessment-specific registry. The historical deployment profile pins the global evidence-registry hash, so the global registry and profile remain byte-identical.

The accepted observations are revised retrospective data, not historical vintages. 2022-2023 cases come from a public compilation of DGHS reports. Climate uses a single NASA POWER point for Dhaka Division. The July 2024 reporting gap remains a limitation: unchanged contiguous-history checks reject missing weeks, and approximated rows remain prohibited. A file with that gap must satisfy the existing history requirements without filling it with invented observations.

Assessment p2-v4 reuses the exact p2-v3 fold, candidate, comparison and recommendation rule values and the current `candidate_models.json`. Its evidence remains separate from synthetic qualification evidence and current forecast authority.

The governed-monitoring implementation explicitly refuses p2-v4 assessment packages. This also excludes them from later reassessment scans when an unrelated synthetic forecast triggers monitoring. Monitoring policies and schemas remain unchanged.

Scope checks reviewed:

- `lib/runtime/deployment-scope.ts` and `product_scope.json`: unchanged. Their hard check declares operational forecast coverage; it does not inspect uploaded assessment geography or sources.
- `analytics/deployment_profiles.py` and `profile.json`: unchanged. Upload validation reads raw profile identity/feature metadata, rather than invoking the synthetic deployment-profile validator. The assessment policy loader reads the raw profile for deployment identity; p2-v4 geography is governed by the assessment schema instead of the operational profile. The Python validator and validation route now resolve forecast assignments only for Quick Forecast, so absent synthetic forecast authority cannot block an assessment upload.
- `analytics/input_validation.py` around line 535: unchanged. The name-derived geography ID applies to operational zones, not uploaded dengue or climate rows. Runtime uploads retain explicit geography level, ID and name.
- `runtime_portfolio_benchmark.py` and its schemas: unchanged. Source authority is pinned to the p2-v3 policy identity/hash before any synthetic-scope classification. The artifact schema also requires p2-v3. A p2-v4 package is rejected as qualification evidence.
- `DataModeBanner.tsx` and historical validation copy: unchanged. The banner describes the Overview forecast, and the historical components describe bundled synthetic benchmark evidence. Uploaded validation and assessment components explicitly label p2-v4 as real retrospective DGHS data, with approvals and forecasts disabled.

Tests use generated contract fixtures, not empirical DGHS observations. Passing tests establish software acceptance boundaries, not real-world model performance or coverage of a particular external upload.
