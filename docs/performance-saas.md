# Load test: many tenants on one instance

What `performance.md` does not cover: one instance with the tenants of a SaaS platform and writes among the reads (every write empties the
result cache, so the cached numbers there do not apply).

```bash
node --no-warnings --import tsx scripts/perf-saas-seed.ts --data-dir ./perf-saas --tenants 200   # 2.5 M contacts, 5 M messages, 7 GB
PGHL_DATA_DIR=./perf-saas PGHL_CLOUD_MODE=1 PGHL_BEHIND_PROXY=1 PGHL_HOST=127.0.0.1 PORT=4800 PGHL_BACKUPS=0 PGHL_FORMS_PER_MINUTE=100000 PGHL_SQLITE_MMAP_MB=10000 PGHL_SQLITE_CACHE_MB=256 npm start
node scripts/perf-saas-load.mjs --data-dir ./perf-saas --rate 10,20,40 --seconds 60 [--campaigns 20]
```

The load is open loop (a slow server does not slow the clicks down): 87 % reads of the main screens, 13 % writes, random tenants. Measured on an
Apple laptop with 16 GB that was also busy with other things; `log`/local mail sink, no network. Not a VPS measurement.

| Data | Build | Load | p50 | p95 |
|---|---|--:|--:|--:|
| 200 tenants, 7 GB, less free RAM than data | before | 10/s | 99 ms | 1 187 ms |
| same | before | 20/s | 838 ms | 6 835 ms (6 errors) |
| same | after | 10/s | 36 ms | 119 ms |
| same | after | 30/s | 32 ms | 132 ms |
| same | after | 40/s | 531 ms | 8 221 ms (3 errors; waiting for the disk, about a third of a core used) |
| 50 tenants, 1.6 GB, in RAM | after | 80/s | 3 ms | 27 ms |

Runs on the 7 GB data varied: an earlier run after the changes froze for up to 45 s at 30/s (waiting for the disk, hardly any CPU).

What was changed: translations of repeated texts are remembered, helpdesk defaults are built once (health scores rebuilt them per contact),
big answers are compressed in one piece, the customer list reads one page instead of sorting the sub-account, indexes
(`perf-indexes` 003, `message-triggers` 002), campaigns of several sub-accounts send at once, an unhandled rejection no longer ends the process.

Rules of thumb: **RAM at least the size of the database**; `PGHL_SQLITE_MMAP_MB` above the database size (the default 256 was the worst case);
disk = database x (2 + `PGHL_BACKUP_KEEP`), 14 copies by default. Background jobs run one after the other: workflows continue at
most 200 waiting runs per 15 s for the whole instance; a campaign sends 30 messages per 15 s unless the sub-account's batch is raised.
