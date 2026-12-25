# Homelab additions to career-ops

This branch (`homelab`) is upstream career-ops plus:

- **Roles page** (`/roles` in the web UI): every evaluated role as a card, with
  filters that combine (text, location, region tag, category, min score, status,
  defence / too-senior / triage flags) and a score sort kept across filters.
  Each card shows the place (as posted) and the work mode (Remote / Hybrid /
  On-site / mode unknown), with a work-mode filter. Categories, region chips and
  "highlight places" (a star label on matching cards; no effect on score or order)
  are per install, from `config/roles-board.json` (git-ignored; start from
  `config/roles-board.example.json`).
- **Nightly kit** (`homelab/nightly/`): full scan, then career-ops Map scans of *all*
  `title_filter.positive` keywords in blocks of 24 until each is read to its end,
  Haiku triage (worth / maybe / skip), Sonnet evaluation of worth + maybe.
- **Readers** (`homelab/readers/`, copied to `local/` by install.sh), for `local_parser`
  entries in `portals.yml`; scan.mjs applies title, location and age filters and dedup:
  - `bernstein-jobs.mjs` (Bernstein Network job board), `jobbnorge-jobs.mjs <employerId...>` (Jobbnorge)
  - `nature-careers-jobs.mjs ["term" ...]`: Nature Careers public RSS search feeds
  - `finn-jobs.mjs ["term" ...]`: FINN.no (Norway) public search result pages
  - `helmholtz-jobs.mjs`: all Helmholtz centres, two public XML exports
  - `sintef-jobs.mjs`: SINTEF's public HR-Manager vacancy list
  - `euraxess-jobs.mjs`: works only partly (the page ignores search terms without JS and
    shows the newest 10); keep EURAXESS on email alerts
  Polite by design: one pass per night, a pause between requests, an honest user agent,
  public pages and feeds only. AcademicPositions and Jobindex block automated reads:
  use their email alerts. Example `portals.yml` entries: `homelab/readers/portals-readers.snippet.yml`.
- **Job-alert mail reader** (`homelab/mail/`): reads a dedicated mailbox over IMAP
  every night before triage and queues the postings from alert mails like scanned jobs.
- `portals-location-remote.snippet.yml`: location rule where a bare Remote passes
  and remote tied to the US / Canada / APAC is dropped.

No personal data lives in this repo: CV, profile, portals.yml, tracker, reports and
per-install configs are git-ignored and stay on each machine.

## Install on an existing checkout (e.g. a v2.0.0 clone of upstream)

Run in the checkout root (the folder with `scan.mjs`). Your own files (cv.md,
config/profile.yml, modes/_profile.md, portals.yml, data/, reports/, ...) are
git-ignored, so none of this touches them.

```sh
git status --short                 # anything listed with M is a local edit to a tracked file:
                                   # back it up (git stash) before the checkout
git remote add fork https://github.com/denisalevi/career-ops.git
git fetch fork
git checkout -b homelab fork/homelab
sh homelab/install.sh              # copies kit + readers into local/, makes configs if missing
```

`git checkout` refuses (and changes nothing) if an untracked file would be
overwritten, for example Roles page files from an earlier patch: move those aside
and run it again.

Then:

1. Edit `local/nightly/nightly.config.json`: `label`, `start` (offset from other
   installs on the same Claude plan), `map_not_before` / `map_deadline` (the Map
   catalog rebuilds at about 01:40 Europe/Berlin), `workers` (3 on a 4 GB machine),
   `triage_location_rule`, `region_tags`, `worker_rules`.
2. Edit `config/roles-board.json`: one category per archetype in `modes/_profile.md`
   (`pattern` is a case-insensitive regex on the report's archetype text),
   `regions` matching the tags in `region_tags`, and `highlight` places.
3. Add this house rule to `modes/_custom.md` (under Output Preferences), so every
   evaluation writes the two header lines the Roles page reads (older reports get
   them derived from the report and archived JD text):
   `- **Place and work mode in every evaluation report.** Right after the **Region:** header line, write exactly two more lines: **Place:** <city, country as the posting states it; several separated by " / "; "not stated" if none> and **Work mode:** <exactly one of Remote | Hybrid | On-site | mode unknown>. Take the work mode only from what the posting says; if it does not say, write mode unknown. Never guess either field.`
   The nightly scripts state the same rule in their worker prompt.
4. `portals.yml`: `index_per_company: 10000` (top level, no per-company cap on Map
   offers) and the remote rule from `homelab/portals-location-remote.snippet.yml`.
   Run `node validate-portals.mjs` afterwards.
5. Map consent is asked once on the first scan that uses the Map.
6. Web UI: `node web/scripts/web-service.mjs restart` (rebuilds), then open `/roles`.
7. Test: `node local/nightly/triage-eval.mjs --dry-run` (triage only), then
   `sh local/nightly/install-cron.sh`. Remove the cron entry with `sh local/nightly/off.sh`.

## Job-alert mails

`homelab/mail/mail-alerts.mjs` runs in the nightly `eval` step, before the Haiku
triage, and does nothing when `local/mail-alerts.env` is missing. It logs in over
IMAP, reads UNSEEN mails, and:

- alert mails (EURAXESS, Nature Careers, AcademicPositions, FINN, SINTEF, Jobindex,
  WILDLABS, and other boards by link shape): takes each posting link and its title,
  resolves tracking redirects (no page body read, private addresses refused), drops
  tracking parameters, and adds new ones to `data/pipeline.md` Pending and
  `data/scan-history.tsv` (dedup against both);
- mailing-list posts (Comp-Neuro, Connectionists): the mail text is the ad. It is
  saved as `jds/mail-<id>.md` and queued as `local:jds/mail-<id>.md`; the nightly
  evaluation reads that file as the JD.

Processed mails are marked seen and remembered in `data/mail-alerts-state.json`.
Nothing is deleted, moved or sent. Mail content is untrusted data: only links and
text are taken from it, and unsubscribe / confirm / settings / login links are never
resolved. Titles are not run through `title_filter`; the Haiku triage decides.

Set up:

1. A mailbox that only receives job alerts (an app password if the provider has
   them). Subscribe the alerts and lists to it. Several machines can share one
   mailbox through aliases (`alerts-lab2@…`, for providers without plus
   addressing) or plus addresses (`alerts+lab2@…`): on a second machine set
   `MAIL_ONLY_TO=alerts-lab2@…` (one or more, comma-separated); on the machine
   that reads the main address set `MAIL_NOT_TO=` to the other machines'
   addresses, so their mails stay unread for them.
   Or shared mode (`MAIL_SHARED=1` on every machine): all machines read all alert
   mails and each triages them against its own profile; nothing is marked seen.
2. `cp homelab/mail/mail-alerts.env.example local/mail-alerts.env`, fill in host,
   port, user and password, then `chmod 600 local/mail-alerts.env` (the reader
   refuses a file others can read).
3. Test: `node homelab/mail/mail-alerts.mjs --dry-run` (reads and reports, changes
   nothing, leaves mails unseen). Manual run: `sh local/nightly/run.sh mail`.

Tests: `node --test tests/homelab-*.test.mjs` from the repository root (the mail fixture tests need `npm install` in homelab/mail first).

## Updating

```sh
git pull                            # on the homelab branch
sh homelab/install.sh --update      # replaces changed kit files in local/, keeps .bak copies
node web/scripts/web-service.mjs restart
```

Upstream releases are merged into `main`, then `main` into `homelab`; installs only
pull `homelab`. Prefer that over career-ops' own `update-system.mjs apply`, which
does not know about the homelab changes.

## Big one-off runs

`node local/nightly/triage-eval-catchup.mjs --stop-new 11:50 --hard 11:59 [--parallel 3] [--reuse-triage]`
streams JD fetches per worker group, workable locations first, and leaves unfinished
jobs in Pending. Start it with `systemd-run --user --unit=co-eval ...` so it survives
a session restart. Keep `--parallel` at 3 and one browser on 4 GB RAM.

## When the usage limit cuts a night short

The nightly stops: no retries at night, so the limit is not used up again by morning.
What is left stays in Pending, and the next night (or a run by hand) takes it. To work
it off in the day, start `local/nightly/retry-eval.sh` (for example with
`systemd-run --user --unit=co-eval-retry "$PWD/local/nightly/retry-eval.sh"`): it runs the
catch-up runner, tries again every `retry_wait_min` minutes (default 30) after a usage
limit, and stops before the next night: no new work from 30 minutes before `start`.
Its log is `data/nightly/retry-eval-<date>.log`; while it runs, that night's `eval` step
leaves the new finds to it.

## Keyword audit

`node local/nightly/keyword-audit.mjs`: hits and unique hits per keyword, unique split
by the location filter (no LLM calls).
