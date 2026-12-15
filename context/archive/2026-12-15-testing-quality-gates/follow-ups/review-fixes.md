# Poprawki z przeglądu implementacji (2026-12-15)

Źródło: `../reviews/impl-review.md` (dziesięć ustaleń, wszystkie rozstrzygnięte). Poprawki w kodzie i dokumentach są w gałęzi `testing-quality-gates-review`. Tu zostają tylko kroki, których agent nie wykonuje albo które czekają na okazję.

## Wykonane w gałęzi

- F1: `permissions: contents: read` w `.github/workflows/ci.yml`.
- F2: trzy zdania o „braku sekretu Supabase w GitHubie” (CLAUDE.md `## CI`, `release-checklist.md` sekcja 1, `test-plan.md` §7) mówią, że nie ma poświadczenia czytającego ani zapisującego produkcję, a job `ci` ma tylko adres projektu i klucz anon.
- F3: README, Deployment: `migration list --linked` osobno (odczyt), `db push` osobno (zapis, krok autora).
- F4: runner w `try/catch` z kodem 2; dokument z kluczem `error` albo `_tag` to „not checked”; ochrona `run.stderr`; poprawiony komentarz o krótkim prefiksie liczbowym; pięć nowych testów.
- F5: runner wypisuje `Linked project: <ref>` na początku i `Project checked: <ref>` na końcu; dokumenty każą porównać ref z projektem Workera.
- F6: test złej strony lokalnej, test wersji tylko na produkcji spoza 14 cyfr, nagłówek testu z pochodzeniem kształtów wierszy.
- F7: `wrangler tail` przez `Out-File -Encoding utf8`, osobny blok `Remove-Item`, opis zawartości pliku.
- F8: sekcja 8 checklisty jako zapis wykonania, wiersz macierzy dostępu, data w Freshness Ledger, `git diff` przed `git restore`, uwaga o nadpisywaniu całej reguły przez `PUT`.
- F9: `lint-staged` ESLint na `*.{ts,tsx,astro,js,mjs,cjs}`.
- F10: addendum w `plan.md`, `infrastructure.md` (Getting Started, krok 3), notka przy linii `roadmap.md`.

## Do zrobienia przez autora

- [ ] Usunąć w ustawieniach repozytorium dwa sekrety, których nie używa żaden workflow: `CLOUDFLARE_API_TOKEN` i `CLOUDFLARE_ACCOUNT_ID` (Settings, Secrets and variables, Actions). Wdrożenie idzie z maszyny autora, więc workflow ich nie potrzebuje.
- [ ] Gdy następna migracja będzie czekała na `db push`: uruchomić `npm run deploy:check` (kod 1), zapisać prawdziwy wiersz `--linked` z wersją tylko lokalną (`"remote": ""`) i dołączyć go do `src/lib/migration-gate.test.ts` w miejsce wiersza zapisanego z `--local`.
