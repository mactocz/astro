<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Planner lists ui

- **Plan**: context/changes/planner-lists-ui/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5, 6, 7
- **Date**: 2026-12-07
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 8 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Evidence (success criteria, run on HEAD e58ab2e)

- `npm run lint`: 0 errors, 62 warnings (all new, see F1); `npx astro check`: 0/0/0; `npm test`: 32 files, 2690 tests; `npm run build`: ok.
- `npm run smoke` against `npm run preview` on the local stack: 1655 steps, 0 failures (9 of them the new navigation steps; with a deliberately broken header 9 steps failed, so they guard something).
- Guard (7.1): a literal added to `pages/shifts/index.astro` and to `components/lists/classes.ts` made `ui-guard.test.ts` fail for both; reverted.
- Error page (6.4): through `scripts/failing-supabase-proxy.mjs` the four lists, `/absences?requests=1`, an employee's page and `/my-schedule` of an employee answered 500 with the Polish page, `no-store`, the right retry address and no error text.
- Measurement (2.4, 3.3, 4.3, 5.3): the phase 7 run of the `lists` set measured 0 action links outside the frame at 768, 1024 and 1280 px on all four lists, also for the longest values, and no sideways scroll at 390 px.
- Screenshots: 26 of 105 viewed by the reviewer (and 8 by the implementer) in both folders: only "Przykładowa Zofia", `@example.com`, "Etykieta testowa" and invented shift names; dates, numbers and statuses are real by design. No secrets in the diff of the change (the one pattern hit is the placeholder `<SERVICE_ROLE_KEY>` in a comment).
- Manual items: all marked `[x]` with a commit; 6.5, 6.6, 7.4, 7.5 confirmed by the author in this session.

## Findings

### F1 — 62 new lint warnings on the four rewritten lists

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/employees/index.astro, shifts/index.astro, schedules/index.astro, absences/index.astro
- **Detail**: `npm run lint` passes (exit 0) but reports 62 warnings of `astro/prefer-class-list-directive` ("Unexpected `class` using expression"): employees 15, shifts 12, schedules 20, absences 15. The same four files had 0 warnings before the change (checked on `be1fe56^`). They come from `class={tableHeadClass}`-style attributes. The project's lint-staged runs `eslint --fix` on `*.astro`, which would have rewritten them, but the pre-commit hooks are not installed in this checkout, so nobody did.
- **Fix**: Run `npx eslint --fix` on the four pages (the rule is auto-fixable; the rendered classes are the same), then lint, test, build and smoke again.
- **Decision**: FIXED (Fix now): `npx eslint --fix` on the four pages; `npm run lint` now reports 0 warnings.

### F2 — Classes of the action cell and the card link are copied into four pages

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Pattern Consistency
- **Location**: `px-4 py-3 text-right whitespace-nowrap` at employees:92, shifts:65, schedules:120, absences:245; `mt-3 inline-block py-1 text-sm` (with `rowLinkClass`) at employees:129, shifts:87, schedules:159 and 168, absences:280
- **Detail**: This is the copying (charge C4 of the research) that the change set out to remove, left in two small places, while the new rule in `CLAUDE.md` tells the next agent to build a list from the classes of `components/lists/classes.ts`. The reviewer also reports the card title (`font-semibold wrap-anywhere text-foreground`; the schedules page has a variant without `wrap-anywhere`) and `space-y-3 md:hidden` repeated; the second reviewer's evidence for those two was not re-checked.
- **Fix**: Add `actionCellClass` and `cardActionClass` (and, if the repeat is confirmed, a card-title class) to `classes.ts` and use them in the four pages.
  - Strength: One place for the next list to copy from; the smoke test reads cells by position and rows by `data-*`, not by class, and the guard covers the new constants.
  - Tradeoff: Touches all four lists again after their approval; needs lint, test, build and smoke once more.
  - Confidence: HIGH — the constants exist for the other classes already and the five literals are identical.
  - Blind spot: The card-title variant of the schedules page may be intentional (a label that must not break).
- **Decision**: FIXED (Fix now): `actionCellClass`, `cardActionClass` and `cardTitleClass` added to `classes.ts` and used in the four pages; `wrap-anywhere` is added to the title only where a user typed the name (the period of a schedule keeps the base class). No copied literal is left in the pages.

### F3 — "Quiet" invite button overrides a colour and has no visible edge

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/components/employees/InviteButton.tsx:43,50-54
- **Detail**: The plan says the other states go in `outline` or `secondary` "bez nadpisanych kolorów". The button adds `quiet && "text-foreground"` to the `outline` variant (the comment says why: `outline` sets no text colour). The `outline` border is `--border` (white 10%) on `bg-background`, and the `dark:` variants of `button.tsx` never apply because the app does not use `.dark`, so "Resetuj hasło" and "Wyślij ponownie" are dark chips with no visible edge on `after/list-employees-1280.png` (before the change the edge was white 20%). The label identifies the button, so this is a lost affordance, not a WCAG failure. The author confirmed the look in step 4.4.
- **Fix**: Use the `secondary` variant for the quiet states and drop the `text-foreground` override.
  - Strength: The variant brings its own text colour (`secondary-foreground`) and a surface close to the previous `bg-white/10`; the plan names it.
  - Tradeoff: Needs a look at the result (hover is `bg-secondary/80` on a cell that is itself `bg-secondary`), and the `after/` pictures of the employee list and the invite states would be taken again.
  - Confidence: MED — not rendered yet.
  - Blind spot: Contrast of the label on the stacked surfaces was not measured.
- **Decision**: FIXED (Fix now): the quiet states use the `secondary` variant; the `text-foreground` override and the unused `cn` import are gone. The pictures of the employee list and of the invite states were taken again; the buttons now have a visible light-grey surface.

### F4 — Retry link of the error page: leading slashes and non-GET requests

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/500.astro:12,19-21
- **Detail**: `retryHref` is `Astro.url.pathname + Astro.url.search`; a path starting with `//` would give a protocol-relative link. It is not reachable today: Astro collapses duplicate slashes in the URL it hands to a page (`collapseDuplicateSlashes` in `core/fetch/fetch-state.js:216`), there is no catch-all route, and `access.ts` already treats `//` as hostile. Separately, after a 500 of a POST (a route with an uncaught exception) the link asks for the same address with GET, which a POST-only route answers with 405.
- **Fix**: Build the address as `` `/${Astro.url.pathname.replace(/^\/+/, "")}${Astro.url.search}` `` and show the link only when `Astro.request.method === "GET"`; otherwise only "← Strona główna".
- **Decision**: FIXED (Fix now): `retryHref` always has exactly one leading slash and the link is shown only for GET. Checked through the proxy: the four lists, `/absences?requests=1`, an employee's page and `/my-schedule` of an employee still answer 500 with the right link.

### F5 — The error page has no automated coverage

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs (no step), src/lib/ui-guard.test.ts (colour literals only)
- **Detail**: Nothing in CI renders `500.astro`. Its check is the manual procedure with the proxy and an edit of `dist/server/.dev.vars` (step 6.4, `visual-gate.md`), which this review repeated by hand. A change of `AuthCard`, `Layout` or the Astro version could break the page unseen.
- **Fix**: Add a smoke step that opens `/500` as the planner and asserts the four texts, `no-store` and the retry link `/500`.
  - Strength: Catches a broken page, a lost title or a lost retry link in CI with no proxy.
  - Tradeoff: Rendering the page directly is not the same as Astro rendering it after a failure (middleware, status), so it proves the template, not the handler.
  - Confidence: MED — `/500` is planner-only by default deny, but what a direct request returns (status 200 or 500) was not checked.
  - Blind spot: The status of a direct request to `/500` and how it behaves on workerd.
- **Decision**: FIXED (Fix now): smoke steps `GET /500` and `GET /500?x=1` as the planner (a direct request answers 500 with the page, `no-store` and a retry link to the same address with its query; the anonymous visitor gets 401). Break check: with a changed link text exactly these two steps failed. The handler after a real failure stays covered by the manual procedure with the proxy.

### F6 — The proxy can die on a socket error after the headers are sent

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/failing-supabase-proxy.mjs:70-74
- **Detail**: `upstream.on("error")` calls `outgoing.writeHead(502)` unconditionally. An `ECONNRESET` while the body of a hand-on response is streaming throws `ERR_HTTP_HEADERS_SENT`, uncaught, and the proxy stops in the middle of a run. A client that goes away also leaves the request to the upstream open.
- **Fix**: `if (outgoing.headersSent) { outgoing.destroy(); return; }` before `writeHead`, and `outgoing.on("close", () => upstream.destroy())`.
- **Decision**: FIXED (Fix now): `outgoing.headersSent` guard before `writeHead(502)` and the request to the target is destroyed when the client goes away before the answer is whole.

### F7 — Invite states are photographed without checking that they appeared

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/start-page-shots.mjs:817-839 (`inviteStateShots`)
- **Detail**: After the click the script waits a fixed 500 ms and saves a picture named `invite-pending` or `invite-error`, logging "taken". If the island had not hydrated (`HYDRATE_MS` is also fixed) the click is lost and a picture of the resting state is saved under that name. No data can leak (the check before saving still runs), but the gate would silently not show the state. `headerShot` asserts its `aria-current`; this has no such assertion.
- **Fix**: Before `checkedShot`, assert that "Wysyłanie..." (pending) or an element with `role="alert"` in `main tbody` (error) is on the page, and throw when it is not.
- **Decision**: FIXED (Fix now): `inviteStateShots` asserts that `Wysyłanie...` (pending) or a `role=alert` in `main tbody` (error) is on the page before the picture is saved; the run passed.

### F8 — The "longest allowed" e-mail in the measurement is 76 characters, the app allows 254

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: scripts/start-page-shots.mjs:597; src/lib/services/employee.ts:5,56
- **Detail**: The plan measures the action links "for the longest allowed values". The e-mail is `"a".repeat(64) + "@example.com"` (76 characters) while `EMAIL_MAX_LENGTH` is 254 and the schema does not limit the local part. The other values (names 100 + 100, shift 50, label 60) are at their limits. `typedAddressClass` (`wrap-anywhere`, `min-w-52`) should behave the same for a longer address, but that was not measured.
- **Fix**: Use `"a".repeat(242) + "@example.com"` (254 characters, still ends with `@example.com` for the check) and run the measurement again, into a temporary folder.
- **Decision**: FIXED (Fix now): the longest e-mail of the measurement is `a` x 242 + `@example.com` (254 characters); measured again: 0 action links outside the frame at 768, 1024 and 1280 px on all four lists.

### F9 — `CLAUDE.md` says only the data of employees is replaced in the pictures

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: CLAUDE.md:108
- **Detail**: The "Design tokens (UI)" point reads "the data of employees is replaced in the page and checked before every picture". The script also replaces shift names, schedule labels and the people in the absences (`LIST_VALUES`). A next agent reading the rule could think the other texts are left as they are.
- **Fix**: Reword to "the texts of the data (names, addresses, shift names, labels) are replaced in the page and checked before every picture".
- **Decision**: FIXED (Fix now): `CLAUDE.md` now says that the texts of the data (names, addresses, shift names, labels) are replaced and checked before every picture.

### F10 — Small unplanned additions

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: scripts/smoke.mjs:2337-2339; CLAUDE.md:31; scripts/start-page-shots.mjs
- **Detail**: Beyond the plan: the `textOf` helper of the smoke test now cuts whole tags (`ANY_TAG`), because the classes of `buttonVariants` hold a `>` (commit `20b4596`; the expectations of the steps are unchanged); a sentence in "Rendering mode" of `CLAUDE.md` about `500.astro` and the section links; the pictures `list-nav-subpage-390`, `list-nav-forced-390`, `list-employees-invite-disabled-1280` and `list-absences-requests-empty-1280`, and the `error` set refusing to run without Supabase variables. All are harmless and follow from the plan; none touches what "What We're NOT Doing" lists.
- **Fix**: Accept; optionally note them in `change.md`.
- **Decision**: FIXED (Fix now): the additions are accepted and listed in `change.md` (Decyzje w trakcie wdrażania).

## Triage

Fixed: F1, F2, F3, F4, F5, F6, F7, F8, F9, F10 (10). Skipped: none. Accepted risk: none. Lesson: none.

Checked after the fixes: `npm run lint` 0 errors and 0 warnings, `npx astro check` 0/0/0, `npm test` 2690 passed, `npm run build` ok, `npm run smoke` 1657 steps and 0 failures (two new), the error page through the proxy (all pages 500 with the right link; the six pictures of the `error` set are byte for byte the ones already in `after/`), the `lists` set taken again (58 pictures, the check of replaced data passed, 0 links outside the frame).
