# Slime Core — agent context

Public MIT kernel, not a full Slime product distribution. Keep `backend/app/core`, `backend/app/**/core`, generic module registries and shared frontend controls aligned with the upstream kernel. Do not publish master-source licensing, production deployment files, real `.env` files, tokens, diagnostic reports, or optional product modules.

The standalone public schema uses `0001_core_v1 -> 0002_add_user_language -> 0003_core_webapp_storage_telegram`. Do not mix it with the private product migration chain. The 0003 migration widens the version column before recording its 33-character revision. Keep existing database volume names. Do not downgrade ClickHouse on an existing volume. The public default remains 26.7.3.19; the source archive's pinned 24.12 image may be selected for a fresh volume only.

Frontend manifests are discovered from installed `./*/manifest.js` files; compose defaults to core. Shared optional-module controls remain reusable, but their endpoints require the corresponding external module. Article-link helpers live in shared navigation. Helpdesk ClickHouse tables and non-core stream entries are enabled only with their modules. Optional rekey imports are lazy and a failed operation rolls back. `DATA_ENCRYPTION_KEY` is separate from JWT signing; keep the old key until the rekey procedure succeeds. Core audit/metrics ACK durability and extended runtime scenarios are not certified by this sync.

For a future ZIP patch, include only files added or replaced, keep paths relative to repository root, update this context and CHANGELOG, and document any public-specific adapters. Do not claim a live regression unless it was executed. Run Docker/Vite, fresh migration and an upgrade test before releasing.
