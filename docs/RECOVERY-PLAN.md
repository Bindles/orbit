# Orbit recovery plan — decision for Nick

26 December 2026. This is a decision doc only. It adds no bucket, cron job,
trigger, code or spend. All prices are estimates, not quotes. Check them against
your bill before you approve.

## What Nick must approve

1. **Set the promise:** RPO 24 hours, RTO 4 hours for a lost room or database,
   and 1 hour for one lost media file. Orbit has no timed promise today.
2. **Add an independent media copy:** a second private R2 bucket, preferably in
   a second Cloudflare account, with a **$1 per month** cap (estimate:
   **$0.00** at 10–100 circles, **$0.30–$0.80** at 1,000 circles).
3. **Add a daily D1 export:** 03:00 UTC, kept 30 days in that second bucket,
   run by a scheduled GitHub Actions job and rerun by Nick only (estimate:
   **under $0.05 per month**).

## The promise today, and the numbers to set now

**RPO** means the most data we can lose, measured in time. **RTO** means the
time to bring a working service back. Both are promises only after a preview
drill proves them. The preview drill is still open.

| Loss | Orbit can promise today | Recommended now | Why this number |
| --- | --- | --- | --- |
| Lost room | No timed promise. The owner can use a manual **Backup circle** ZIP or one of the last 8 saved copies in the same R2 bucket. If no copy was kept, the room is gone. | **RPO 24 h, RTO 4 h** | One daily D1 export and one daily media copy limit loss to one day. 4 h lets the operator restore, check and hand back the room in the same working day. |
| Lost media file | No timed promise. A saved copy in the same R2 bucket may hold it after an in-app cleanup. A lost bucket loses all media and all saved copies. | **RPO 24 h, RTO 1 h** | The daily copy keeps a second object by key. Copying one object back is quick. A whole-bucket loss uses the 4 h room RTO. |
| Lost database | No timed promise. D1 Time Travel restores a point in time for 30 days on Workers Paid or 7 days on Workers Free. There is no scheduled copy outside D1. The in-app backup leaves out sessions, tokens and push data and restores only into an empty circle. | **RPO 24 h, RTO 4 h** | A daily SQL export survives a deleted or corrupt D1 database and gives a copy outside the provider's Time Travel window. Import into a fresh database and verify takes a short working session. |

Why not 1 hour or 5 minutes: hourly copies add jobs, requests and moving parts
for a small family-and-friends service. A 24-hour RPO is cheap to run and easy
to check. We can tighten it later after the drill shows real restore times.

Today's best fast path stays: in-app saved copies for in-app actions, and D1
Time Travel for mistakes inside its window. Neither is an independent backup.
The recommended numbers are targets until the preview drill is done.

## Independent R2 media copy

**Where it should live.** Put the second copy in a private R2 bucket such as
`orbit-media-copy`, preferably in a **second Cloudflare account**. That gives
separate credentials and a separate 10 GB free tier. A second bucket in the
same account is simpler, but a lost account or token can reach both copies.
The second bucket has no public access. It keeps the same keys under `m/` and
`t/` (media and thumbnails), so a restore does not rewrite links.

**How it works.** A daily job copies new or changed objects from the primary
`FILES` bucket to the second bucket. It keeps objects deleted from the primary
for 30 days before removal. A small list file (a manifest) records the copy time,
object count and bytes. The job never deletes the second copy when the primary bucket
is lost.

**How a restore reads it.** A lost file: the operator copies the object from
the second bucket back to the primary bucket under the same key. A lost
bucket: the operator copies all keys back to a fresh primary bucket and checks
one message with a photo and one voice note. A single room: the operator builds
a ZIP from the second copy and uses the existing **Restore backup** flow into
an empty circle. A single-room restore from a D1 SQL export needs a small
tested script; until that exists, use the owner ZIP or a full restore into a
fresh database. No new public route is needed. The first step is a manual copy
script tested on preview.

**Cost assumptions (estimates).** R2 Standard storage is **$0.0185 per
GB-month** for new pay-as-you-go accounts from 1 January 2027, or **$0.015**
for existing accounts until 15 March 2027. Class A writes/copies cost **$4.50
per million**; Class B reads cost **$0.36 per million**; outbound transfer is
free. The free tier includes 10 GB-month, 1 million Class A and 10 million
Class B requests per month. Sources: Cloudflare R2 pricing page and the
8 December 2026 R2 price update. Numbers below assume the **25 MiB per circle
cap is full**, 100 objects per circle, a daily copy with 5% new or changed
objects, and the 2027 price. Real circles are likely smaller.

| Circles | Copy size | Copy storage per month (estimate) | Operations per month (estimate) | Estimated bill (estimate) |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 0.26 GB | $0.005 gross; **$0.00** with free tier | 1,500 writes + 1,500 reads = $0.01 list; **$0.00** with free tier | **$0.00** |
| 100 | 2.6 GB | $0.05 gross; **$0.00** with free tier | 15,000 writes + 15,000 reads = $0.07 list; **$0.00** with free tier | **$0.00–$0.05** |
| 1,000 | 26.2 GB | $0.49 gross; separate account **$0.30** after 10 GB free; same account about **$0.78** if the primary also holds 26.2 GB | 150,000 writes + 150,000 reads = $0.73 list; **$0.00** with free tier | **$0.30–$0.80** |

These are estimates. The same-account figure depends on total account storage.
A 30-day retention copy for deleted files can raise storage toward double the
worst case; it is still under about $1.60 per month at 1,000 full circles.
R2 Infrequent Access ($0.01 per GB-month plus $0.01 per GB to read) costs less
to store but adds a retrieval fee and a 30-day minimum. It does not fit a fast
single-file restore as well.

## Scheduled D1 export

**How often.** Once a day at **03:00 UTC** (the quiet hour for this small
service). Keep **30 daily files**. Add hourly copies only if the drill shows a
real need.

**Who may run it.** The automatic job runs as a scheduled GitHub Actions
workflow in the existing repository. Only Nick (repository admin) may start a
manual rerun from the GitHub Actions tab. Circle owners and members do not get
this control. The workflow uses a Cloudflare API token limited to D1 export
and write access to the backup bucket. Keep the token in GitHub secrets; never
put it in the repo or docs.

**Where the file goes.** A private backup R2 bucket, separate from `FILES`,
under `d1/orbit-YYYY-MM-DD.sql.gz`. The job creates it with:

```sh
wrangler d1 export <database> --remote --output=orbit.sql
gzip orbit.sql
# upload orbit.sql.gz to the backup bucket as d1/orbit-YYYY-MM-DD.sql.gz
```

The job deletes files older than 30 days. A failed export sends a GitHub
failure notice to the repo admin. The export uses the supported D1 export API
or Wrangler command. Cloudflare warns that an export can pause database
queries while it runs, so keep it at 03:00 UTC and check the duration in the
preview drill.

**Why this is the smallest automatic step first.** It needs one workflow file,
three repo secret names (account ID, database ID, API token) and no Worker
code, no new route, no new binding in the app and no new server limit. It
protects all rooms and account metadata in one small file. Once it runs and
the restore works on preview, add the daily media copy. Media is larger and
needs the second bucket and copy credentials first.

**Cost assumptions (estimates).** Same R2 Standard prices as above. D1 on
Workers Free includes 5 GB storage, 5 million rows read per day and 100,000
rows written per day; Workers Paid starts at **$5 per month** and includes
5 GB storage and 25 billion rows read per month, with overage at $0.75 per
GB-month and $0.001 per million rows. D1 Time Travel has no extra charge.
Sources: Cloudflare D1 pricing, limits and Time Travel docs. Numbers below
assume **250 KB of raw database rows per circle**, about 1,000 rows per circle,
and SQL gzip at 25% of raw size. Current production D1 is about 0.3 MB total
from the Sites usage view; this is the only measured size. The per-circle
figure is an estimate.

| Circles | Raw database (estimate) | One gzipped export (estimate) | 30 files kept (estimate) | Storage per month (estimate) | Estimated bill (estimate) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 2.5 MB | 0.6 MB | 19 MB | $0.00 | **under $0.01** |
| 100 | 25 MB | 6.3 MB | 188 MB | $0.003 | **under $0.01** |
| 1,000 | 250 MB | 62.5 MB | 1.9 GB | $0.035 | **under $0.05** |

The storage sits inside the 10 GB-month R2 free tier at all three sizes.
About 1 million rows read per day at 1,000 circles is inside the Workers Free
daily row limit and far below the Workers Paid monthly allowance; the
estimate assumes **$0.00** for D1 reads. GitHub Actions for a small private
repo normally fits the included minutes; estimate **$0.00**. If a new Workers
Paid plan were required for a Worker cron or Workflow, add **$5 per month**;
the GitHub Actions route avoids that. All numbers exclude tax and assume the
existing Freebuff Sites setup covers the current D1 and R2 use.

## Manual today, automatic next

Manual today:

- Owner **Backup circle** ZIP download and **Restore backup** into an empty
  circle.
- Admin **Saved copies** rollback after a confirm. Copies are made
  automatically before four in-app actions, but they stay in the same R2
  bucket and last 8 only.
- D1 export before a schema change or release, run by hand.
- D1 restore from Time Travel or SQL, with no tested runbook.
- Media copy: none outside the primary R2 bucket.
- Preview restore and rollback drill: not run.
- RPO and RTO: not set.

Automatic, in this order:

1. **Daily D1 export** (smallest first): GitHub Actions at 03:00 UTC, one
   gzipped SQL file in the private backup bucket, 30 days kept, failure notice
   to Nick. Test one restore on preview before calling the RPO real.
2. **Daily incremental media copy**: copy new or changed media and thumbnails
   to the second R2 bucket, keep deleted objects 30 days, write a manifest.
   Restore by copying keys back or building a ZIP for empty-circle restore.
3. **Quarterly preview drill**: use preview data only. Time a D1 restore and a
   media restore. Record real times in `docs/OPERATIONS.md` and
   `docs/RELEASE.md`, then tighten or keep the RPO and RTO numbers.

Keep manual: the owner's in-app backup and restore, and the final restore
decision. Do not make restore automatic. A person must confirm the target and
check the result.
