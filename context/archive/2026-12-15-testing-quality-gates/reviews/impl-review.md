<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Bramki jakości: CI, commit i wdrożenie (etap 4)

- **Plan**: context/changes/testing-quality-gates/plan.md
- **Scope**: Full plan (6 of 6 phases)
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-15
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 7 observations

Reviewed at `master` @ `578abbe` (merge of PR #45). Evidence: two read-only subagent reviews (plan drift; security, reliability, tests, patterns) with the key claims re-checked by the parent (Actions settings, probes of the gate's pure functions, the behaviour of the Supabase CLI on a short numeric prefix), plus every Automated Verification command of the plan re-run on `master` (`lint`, `astro check`, `npm test`: 42 files and 2968 tests, the gate runner with an invalid token: exit 2, the six SQL blocks of the checklist on the local stack, `prettier --check`, the stale-sentence greps, the hook state, and `gh api` reads of the branch protection and of CI). Success criteria all pass; all 31 Progress rows are `[x]` and carry a SHA.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

No planned change is missing or different in intent; every limit of "What We're NOT Doing" is kept (no app code, migration or access-declaration change; no CI deploy job; no Prettier pass over md; no permanent hosted-catalog script; `npm run deploy` was never run). The findings are hardening and wording.

## Findings

### F1 — Unused Cloudflare deploy credentials in a public repository, and a workflow with no `permissions:` block

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:1 (no `permissions:` key); repository secrets
- **Detail**: `gh secret list` shows `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` next to `SUPABASE_URL` and `SUPABASE_KEY`. The repository is public. The only `secrets.*` the workflow reads are `SUPABASE_URL` and `SUPABASE_KEY` (ci.yml:25-26); the two Cloudflare secrets are used by no workflow (test-plan.md §7 says so). Branch protection has no required reviews and `enforce_admins: false`, so a workflow added on a branch of this repository could read a token that can deploy or change the Worker. `ci.yml` also has no `permissions:` block: the token stays read-only only because the repository setting `default_workflow_permissions` is `read` (checked), not because the file says so. The decision of this change is "the gate is local, no deploy job", so these secrets have no user.
- **Fix A ⭐ Recommended**: Add `permissions: contents: read` at the top of ci.yml, and the author deletes the two unused Cloudflare secrets (repository Settings, Secrets and variables, Actions).
  - Strength: Removes the only deploy-capable credential from a public repository and makes the workflow's rights explicit; matches the planning decision (no CI deploy job).
  - Tradeoff: A later CI deploy job needs a new token; deleting secrets is an author action outside the code.
  - Confidence: HIGH — no workflow or tracked file uses them (`git grep`, `gh secret list`), and the default is `read`.
  - Blind spot: The real scope of the Cloudflare token is unknown (not readable from the repository).
- **Fix B**: Add only the `permissions:` block and keep the secrets for a possible deploy job.
  - Strength: Keeps the option of a CI deploy job without recreating a token.
  - Tradeoff: The credential stays readable by any workflow on a same-repository branch.
  - Confidence: MEDIUM — depends on how likely the deploy job is.
  - Blind spot: Token scope unknown; a narrowly scoped token lowers the risk.
- **Decision**: FIXED via Fix A (2026-12-15): `permissions: contents: read` added at the top of `.github/workflows/ci.yml`. Still the author's step: delete the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the repository settings (no workflow uses them; `wrangler deploy` runs on the author's machine).

### F2 — Three documents say "no Supabase secret in GitHub", but the `ci` job uses two

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: CLAUDE.md:136; context/deployment/release-checklist.md:49; context/foundation/test-plan.md:196
- **Detail**: The sentences "there is no deploy job and no Supabase secret in GitHub" (CLAUDE.md), "W CI nie ma jobu wdrożeniowego ani sekretu Supabase" (checklist) and "Nie ma jobu wdrożeniowego ani sekretu Supabase w GitHubie" (test-plan) contradict ci.yml:25-26, where `ci` reads `secrets.SUPABASE_URL` and `secrets.SUPABASE_KEY`; CLAUDE.md:136 says so itself two sentences earlier. The intended meaning is "no credential that can read or write production" (no database password, access token or service-role key); the two secrets are the project URL and the anon key. The plan's own "What We're NOT Doing" carries the same imprecision.
- **Fix**: Reword the three sentences to "no Supabase credential that can read or write production (no database password, access token or service-role key); the `ci` job holds only the project URL and the anon key for its build".
- **Decision**: FIXED (Fix now, 2026-12-15): the three sentences (CLAUDE.md `## CI`, release-checklist.md section 1, test-plan.md section 7) now say there is no Supabase credential in GitHub that can read or write production, and that the `ci` job holds only the project URL and the anon key for its build.

### F3 — README Deployment puts `db push` next to `migration list` with no warning that it writes to production

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: README.md:252-257 (and release-checklist.md:25-31)
- **Detail**: Step 1 of the README's Deployment section shows `npx supabase migration list --linked` and `npx supabase db push` in one block. A reader can run the block as is and apply every missing migration to the hosted database without reading what they do or checking that `Remote` is empty. The checklist separates the two ("autor", "najpierw przeczytaj, co robią") but the README, which is the first place a newcomer looks, does not. `db push --dry-run` exists in the CLI, but its effect on vault secrets is not established (research of this change), so it is not recommended here.
- **Fix**: Split the README block: `migration list --linked` first (read only); then `db push` as its own block, marked as the author's step ("writes to the hosted database; only when `Remote` is empty; read the migrations first").
- **Decision**: FIXED (Fix now, 2026-12-15): README Deployment step 1 split into a read-only `migration list --linked` block and a separate `db push` block that says it writes to the hosted database, is the author's step and is needed only when `Remote` is empty.

### F4 — Gate edges: an uncaught error exits 1, a document with an `error` key passes, and the 14-digit rule is stated inexactly

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/predeploy-check.mjs:41-55; scripts/migration-gate.mjs:28, 87-101, 128; src/lib/migration-gate.test.ts:66-76
- **Detail**: Three small gaps in a gate whose rule is "everything not understood is exit 2", confirmed by probe. (a) The runner has no try/catch: an uncaught exception exits with code 1, which every document defines as "FAIL: migrations missing" (probe: `evaluateGate(files, {status: 1, stdout: "", stderr: undefined})` throws a TypeError at `run.stderr.split`; today the runner's `?? ""` hides it). (b) Only `_tag === "Error"` (exact case) rejects a document: `{"error": {...}, "migrations": [all applied]}` and `{"_tag": "error", ...}` both give exit 0 "OK" with a CLI exit code of 0; the real CLI error document has no `migrations` key, so this is unlikely, but it is outside the stated rule. (c) Every version on either side must be exactly 14 digits, so a remote-only version such as `0001` gives exit 2 although the header and the documents say a version only on the project is a warning, and the comment at migration-gate.mjs:28 and the test (`2026_short.sql` as a stray "the CLI leaves out") are wrong about the CLI: the CLI lists such a file (checked on the local database: a row `{"local":"2026","remote":"","time":"2026"}`), so the gate would exit 2 for as long as the file exists. That is fail-closed and safe, but the stated rule and the comment are inexact.
- **Fix**: Wrap the runner body in try/catch ending in `process.exit(2)` with the message; reject any document that has an `error` key or a `_tag` of any case; guard `run.stderr` in `interpretCliResult`; say in the header that a version that is not 14 digits, on either side, is "not checked", and correct the comment and the test name about the CLI; add a test for each.
- **Decision**: FIXED (Fix now, 2026-12-15): `scripts/predeploy-check.mjs` runs inside try/catch that ends in exit 2; `parseRemoteVersions` rejects any document with an `error` key or a `_tag` (any case); `interpretCliResult` guards `run.stderr`; the header and the comment of `localMigrations` now say that a short numeric prefix such as `2026_short.sql` is listed by the CLI and keeps the gate at code 2. Five new tests in `src/lib/migration-gate.test.ts` (describe "edges of the rule"); each of three mutations (old `_tag` rule, unguarded stderr, no check of the local side) turns 3, 1 and 2 of them red, and the file was restored.

### F5 — The gate never says which project it checked

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/predeploy-check.mjs:31-39; package.json:19
- **Detail**: `deploy:check` asks the CLI about "the linked project", which is whatever `supabase link` last pointed at (`supabase/.temp/project-ref`). If the link points at another project, the gate prints "OK" for a project that is not the one the Worker uses, and nothing in the output tells the author. The whole point of the gate is to prevent a release against a database that lacks a migration, so a false OK on the wrong project is the failure it is meant to catch. The only automatic hint of a wrong checkout is the remote-only warning, which exits 0.
- **Fix**: Print the linked project's ref as the first line of the output (read `supabase/.temp/project-ref` locally; nothing is sent anywhere) and in the OK line, and say in the checklist to compare it with the project in the dashboard.
  - Strength: Makes a wrong link visible at the moment of the release, with one local file read.
  - Tradeoff: The check is still manual; comparing the ref automatically with the host of `SUPABASE_URL` in `.env` would be stronger but depends on that file holding the hosted URL.
  - Confidence: HIGH — the ref file exists in this checkout (`supabase/.temp/project-ref`).
  - Blind spot: The exact content format of that file was not read.
- **Decision**: FIXED (Fix now, 2026-12-15): the runner prints `Linked project: <ref>` first and `Project checked: <ref>` last (ref read from `supabase/.temp/project-ref`, sent nowhere; "unknown (...)" when the file is missing or malformed). CLAUDE.md, README.md and release-checklist.md section 1 tell the author to compare it with the project of the Worker, and the release record has a field for it. Still manual: the gate does not compare the ref with `SUPABASE_URL` (the author chose to print and compare, not to automate).

### F6 — Test gaps: a bad local side, the `--linked` shape of a mismatch row, and the runner itself

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/migration-gate.test.ts:41-43, 66-76, 97-104; scripts/predeploy-check.mjs
- **Detail**: The header says the expected values come from the real CLI output. That holds for the all-applied `--linked` document (spike.md section 2). The rows that drive the FAIL path (`"remote": ""`) and the warning path (`"local": ""`) were recorded from `migration list --local`, not from `--linked` (spike.md, "Uzupełnienie lokalne"); if `--linked` printed `null` or omitted the side, a real missing migration would give exit 2 with a misleading message (it would still block). The bad-version test cases put the same bad value on both sides, so removing the `row.local` version check at migration-gate.mjs:98 leaves every test green (the remote check still fires). The runner (arguments, timeout, `ENOBUFS`, the mapping of `spawnSync` fields into the run object) has no test.
- **Fix**: Add a case with a bad local side and an empty remote side; state in the test header that the mismatch shape comes from `--local`; optionally record one real `--linked` run that has a local-only row the next time a migration is pending.
- **Decision**: FIXED (Fix now, 2026-12-15), in part: a case with a bad local side and an empty remote side (red when the `row.local` check is removed), a case for a version only on the project that is not 14 digits, and the header of the test file now says where each row shape comes from (`--linked` for the all-applied document, `--local` for a side that is missing). Still open for later: one real `--linked` run with a local-only row, to be recorded when a migration is next pending; the runner itself has no test (its try/catch was checked by running it with an invalid token: exit 2).

### F7 — `wrangler tail … > file` leaves request URLs with single-use tokens in a temp file

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/deployment/release-checklist.md:86-89
- **Detail**: The after-deploy step redirects `npx wrangler tail shiftly --format json` to `$env:TEMP\tail-po.json`. The log holds request URLs with query strings, so an invitation link opened during the tail (`/auth/set-password?token_hash=…&type=invite`, valid for 24 hours, once) would be in the file; headers and cookies may be too (not verified whether `tail` redacts them). The instruction to delete the file is prose outside the code block. In Windows PowerShell 5.1 the `>` operator also writes UTF-16, unlike the catalog block of the same checklist, which uses `Out-File -Encoding utf8`.
- **Fix**: In the block use `| Out-File -Encoding utf8 $env:TEMP\tail-po.json` and add `Remove-Item $env:TEMP\tail-po.json` after the reading step; name `token_hash` and cookies as what the file may contain.
- **Decision**: FIXED (Fix now, 2026-12-15): the block in release-checklist.md section 2 pipes `wrangler tail` through `Out-File -Encoding utf8`, `Remove-Item` is its own block after the reading step, and the paragraph names request URLs with `token_hash` and possibly headers and cookies as what the file may hold (not verified whether `wrangler tail` redacts them).

### F8 — Stale or imprecise lines in the new documents

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/deployment/release-checklist.md:61-65, 218, 226-237, 261; context/foundation/test-plan.md:100, 202
- **Detail**: (a) Section 8 of the checklist says it was executed (line 216), but its steps are still unticked `- [ ]`, line 218 asks to merge PR #43 ("na razie szkic", already merged), and line 261 says the sentence "no job is a required check" in section 1 stops being true, which was already corrected. A reader who repeats section 8 as a recipe follows stale steps. (b) test-plan.md §5 row "kompletność macierzy dostępu" still reads "required after §3 Phase 3" while §3 says stage 3 is `complete`; the neighbouring rows read "required (działa)". (c) The Freshness Ledger (test-plan.md:202) still says "Strategy (§1–§5) last reviewed: 2026-12-07" although §4 and §5 changed. (d) `git restore wrangler.jsonc` (checklist:61-65) discards any intended local edit of that file, and the checklist does not say to look at `git diff` first. (e) The protection `PUT` (checklist:226-237) replaces the whole rule, so re-running it as "do powtórzenia" would reset anything added later in the UI; the read-back shows the checks pinned to the GitHub Actions app, which the legacy `contexts` field does not state.
- **Fix**: Turn the section 8 steps into a record ("wykonane 2026-12-15", boxes ticked or removed, PR #43 sentence dropped); change the §5 access row to "required (działa)"; bump the ledger date for §4 and §5; add "look at `git diff wrangler.jsonc` first"; add "the PUT overwrites the whole rule: read the current one first (the GET below)".
- **Decision**: FIXED (Fix now, 2026-12-15): section 8 of the checklist is a record (ticked steps for the merge, the green run and the protection; read-back and undo stay reusable and unticked), the access-matrix row of test-plan section 5 says "required (działa)", the Freshness Ledger date is 2026-12-15, the `wrangler.jsonc` step says to read `git diff` first, and the `PUT` step says it overwrites the whole rule and to read the current one first.

### F9 — The pre-commit hook does not lint `scripts/*.mjs`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: package.json:68-75; eslint.config.js (`scriptsConfig`)
- **Detail**: `lint-staged` runs ESLint on `*.{ts,tsx,astro}` and Prettier on `*.{json,css}`. The scripts of this repository (including the new `migration-gate.mjs` and `predeploy-check.mjs`) are linted and Prettier-checked by `eslint .` in CI (`scriptsConfig` and `eslint-plugin-prettier`), so an error in an `.mjs` file passes the hook and fails only in CI. This matches what was decided (hook scope "ts/tsx/astro" and "json/css"), so it is a gap to know about, not drift.
- **Fix**: Add `*.{js,mjs,cjs}` to the ESLint glob in `lint-staged`, or state the gap next to the hook paragraph in CLAUDE.md and AGENTS.md.
- **Decision**: FIXED (Fix now, 2026-12-15): the `lint-staged` ESLint glob is `*.{ts,tsx,astro,js,mjs,cjs}`; `eslint` on the two root configs and on every file of `scripts/` exits 0 (checked before widening), and CLAUDE.md and AGENTS.md name the new glob.

### F10 — Edits beyond the files and spots the plan named, and two stale statements outside its list

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: README.md:59-61, 305-312; AGENTS.md:40; CLAUDE.md:132; context/foundation/test-plan.md:66; context/foundation/infrastructure.md:118; context/foundation/roadmap.md:82
- **Detail**: Phase 5 touched places the plan did not list: the README "Available Scripts" lines for `test:e2e`, `deploy:check` and `deploy`, the README CI section (two jobs became four), the `test:e2e` line of AGENTS.md, the "Deploy:" line of CLAUDE.md's Environment section, and the stage 3 row of test-plan.md §3 (`change opened` to `complete`, which is correct: stage 3 is archived). All are consistent with the intent "no document says that e2e is outside CI or that a release is only build and deploy", and none is harmful. Two pre-existing statements outside the plan's file list are now stale: infrastructure.md:118 ("npm run build, then npx wrangler deploy") and roadmap.md:82 ("CI ma lint, build i smoke").
- **Fix**: Record the extra edits as an addendum at the end of plan.md; update the two stale lines or leave them as history and say so.
- **Decision**: FIXED (Fix now, 2026-12-15): addendum "Przegląd implementacji" added to plan.md before `## Progress` (no Progress row touched); `infrastructure.md` Getting Started step 3 now points at `db push` then `npm run deploy` and the release checklist; the `roadmap.md` line is a statement of 2026-10-16, so it was kept and given a dated note about the four jobs instead of being rewritten.

## Triage

All ten findings decided on 2026-12-15 and fixed: F1 (Fix A), F2 to F10 (Fix now). Open for the author: delete the two unused Cloudflare secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`); record one real `--linked` run with a local-only row when a migration is next pending (see `follow-ups/review-fixes.md`).

## Notes (no action proposed)

- The artifact `e2e-test-results` of a public repository can be downloaded by any signed-in GitHub user for 7 days. No `secrets.*` reaches the e2e job; traces and `error-context.md` hold only values of the throwaway local stack. `if: failure()` skips the upload when the job is cancelled by `timeout-minutes`, so a hung run leaves no traces; `if: ${{ !cancelled() && failure() }}` or `always()` would keep them. Optional, and worth a line in test-plan §6.3 that the artifact is public.
- Verified, nothing found: CI secret exposure (only `ci` gets two secrets, `supabase.env` is not uploaded, `source supabase.env` fails closed); job ordering (`supabase stop` with `if: always()` after the upload, no `needs`, no `paths:` filters, so required checks cannot hang as pending); command injection in the runner (argument array, no shell, fixed arguments); the rule of the pure functions under 14 probes (a local-only row anywhere gives 1, an empty history with files gives 1, unreadable output gives 2, remote-only gives a warning with 0); accuracy of exit codes, the 60 s limit, "17 migrations", the four CI jobs and the hook behaviour against the code; the SQL blocks of the checklist (six single `select`s, run on the local stack); every command that writes to production is marked as the author's step.
- Progress rows that rest only on the author's or the agent's word and leave no repository trace (2.2 and 4.2 red probes, 4.3, 4.6, and the author confirmations 2.5, 2.6, 5.6, 6.3, 6.4) were either re-checked in this review (2.3, 4.1, 4.4, 5.1, 5.2, 5.5, 6.1) or are described in test-plan.md §6.6. No row was found unsupported.
