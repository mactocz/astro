---
change_id: testing-grid-consistency
title: Testing grid consistency
status: archived
created: 2026-12-07
updated: 2026-12-11
archived_at: 2026-12-11T10:52:30Z
---

## Notes

<!-- Free-form notes for this change: links, ad-hoc context, decisions that don't belong in research/frame/plan. -->

- Po fazie 1, dla fazy 2: `route.fetch()` + `route.abort()` działa (`e2e/support/network.ts`, serwer 200, przeglądarka `net::ERR_FAILED`); zapas przez `page.request` nie jest potrzebny.
- Po fazie 1, dla fazy 3: `e2e/support/database.ts` woła `save_schedule` z `p_confirm_removals`; zmienić razem z migracją (plan nie wymienia tego pliku).
- Po fazie 1, dla fazy 4: zmienne to `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY` z `npx supabase status -o env` jako `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; na tej maszynie `npx playwright install chromium` wymagało `NODE_OPTIONS=--use-system-ca`.
- Po fazie 2, dla fazy 4: niepewny wpis zostaje także po odmowie przy powtórce (zdejmuje go tylko udany zapis albo odświeżenie); ponad listę z planu jest scenariusz „strona nie przeładowuje się, gdy inny zapis jest w locie”.
- Po fazie 2, otwarte (bez decyzji autora): „Usuń wygenerowane” nie czyści komunikatu o odrzuconym zdjęciu wygenerowanego wpisu, a ponowne kliknięcie dodaje wtedy przypisanie z powrotem. Naprawione 2026-12-11 po przeglądzie implementacji (F2).
- Po fazie 3, dla fazy 4: `README.md` (ok. linii 217) nadal opisuje `confirmRemoval: true` i odpowiedź 409 bez `removalToken`; plan fazy 4 wymienia tylko `CLAUDE.md` i `test-plan.md`.
