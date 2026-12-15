# Bramki jakości: CI, commit i wdrożenie — Plan Brief

> Full plan: `context/changes/testing-quality-gates/plan.md`
> Research: `context/changes/testing-quality-gates/research.md`

## What & Why

Etap 4 planu testów (ryzyko #5): wydanie ma się zatrzymać, zanim użytkownicy zobaczą kod wdrożony przed migracją, a poziom testów z etapów 1 do 3 ma być utrwalony w CI i przy commicie. „Zielone CI to działająca produkcja” jest fałszywe, bo CI stosuje 17 migracji na świeżej bazie i nigdy nie czyta stanu produkcji.

## Starting Point

Wdrożenie to dwa ręczne polecenia, a kolejność „migracja, potem kod” jest tylko w dokumentach. CI ma trzy joby, e2e (10 testów) biegnie wyłącznie lokalnie, hook `.husky/pre-commit` nie działa (brak `prepare`), a `master` nie ma ochrony gałęzi. Stan migracji produkcji jest nieznany z repozytorium: `deploy-plan.md` kończy się na 2026-12-03 i nie zna migracji `20261207120000`.

## Desired End State

`npm run deploy` odmawia wydania, gdy produkcji brakuje migracji z lokalnego katalogu, a gdy nie umie odczytać historii, mówi „nie sprawdzono”. CI ma czwarty job `e2e`. Commit w zainstalowanym checkoucie uruchamia ESLint i Prettier (json/css). Lista kontrolna wydania opisuje odczyty po wdrożeniu, a `master` wymaga zielonych `ci`, `smoke`, `access` i `e2e`.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Gdzie stoi bramka migracji | Lokalne `npm run deploy` z `deploy:check` | Nie wymaga sekretów Supabase w GitHubie ani dostępu CI do produkcji | Plan (pytanie 1) |
| Sposób odczytu | Tylko `supabase migration list --linked`; bez `db push --dry-run` | Wpływ `--dry-run` na sekrety vault jest nieznany | Research |
| Wersja na produkcji, której nie ma lokalnie | Ostrzeżenie, bez blokady | Rollback kodu na nowszy schemat jest zamierzony | Plan (pytanie 2) |
| Porównanie | Po wersji, nie po treści migracji | CLI zna wersje; zmiana treści zastosowanej migracji zostaje w §7 | Plan |
| Nieodczytana historia | Kod 2 „nie sprawdzono”, nigdy zielone | Ta sama zasada co etap 2 (brak danych nie udaje braku problemu) | Research |
| e2e w CI | Osobny job `e2e` z własnym stosem | Równoległość i niezależność od flaków startu Dockera | Research |
| Pre-commit | `prepare: husky`; ESLint na `ts/tsx/astro`, Prettier tylko na `json/css` | Prettier przepisałby 8 dokumentów spoza archiwum i 57 z archiwum | Plan (pytanie 4) |
| Katalog hostowany | Lista kontrolna plus jeden odczyt ręczny, bez stałego skryptu | `db query --linked --file` jest niezweryfikowane | Plan (pytanie 5) |
| Ochrona `master` | Wchodzi do zmiany jako krok autora na końcu | Bez niej „required” w §5 to konwencja | Plan (pytanie 3) |

## Scope

**In scope:** bramka migracji z testem jednostkowym, job `e2e` z artefaktem śladów, aktywacja hooka, `release-checklist.md`, uzgodnienie `README.md`, `CLAUDE.md`, `AGENTS.md`, `test-plan.md`, polecenie ochrony gałęzi.

**Out of scope:** smoke na produkcji, job wdrożeniowy w CI, sekrety Supabase w GitHubie, stały skrypt katalogu na hostowanej bazie, naprawa brakującej migracji na produkcji, formatowanie istniejących `md`, podnoszenie przypiętych wersji, zmiany w aplikacji i bazie.

## Architecture / Approach

Bramka to czysty moduł `scripts/migration-gate.mjs` (porównanie wersji, testowane w `npm test`) i cienki runner `scripts/predeploy-check.mjs`, który woła CLI z `node_modules` i zamienia wynik na kod wyjścia 0, 1 albo 2. Format wyjścia CLI i poświadczenia wynikają z próby autora na hostowanym projekcie (faza 1), nie z przypuszczeń. Job `e2e` kopiuje wzorzec jobu `access`. Dokumenty powstają na końcu, żeby opisywały to, co faktycznie działa.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Próba na hostowanym projekcie (autor) | `spike.md` z prawdziwym wyjściem `migration list`, stanem migracji `20261207120000` i różnicami katalogu | CLI w trybie nieinteraktywnym może nie czytać historii: wtedy faza 2 wraca do autora |
| 2. Bramka migracji | `deploy:check`, `deploy`, test jednostkowy na prawdziwym wyjściu | Parser zbyt łaskawy dla nieznanego wyjścia |
| 3. e2e w CI | Job `e2e` i artefakt śladów | Nieznany czas przebiegu, kolejny `supabase start` jako źródło flaków |
| 4. Pre-commit | Działający hook, poprawione `CLAUDE.md` i `AGENTS.md` | Worktree bez instalacji commituje bez hooka i bez komunikatu |
| 5. Lista kontrolna i dokumenty | `release-checklist.md`, uzgodnione dokumenty, przepis §6.5 | Dokument rozjeżdża się z rzeczywistym wydaniem |
| 6. Ochrona `master` (autor) | Wymagane `ci`, `smoke`, `access`, `e2e` | Czerwony job z infrastruktury blokuje scalenie do ponowienia |

**Prerequisites:** lokalny Supabase i Chromium (`npx playwright install chromium`) do weryfikacji e2e; dostęp autora do hostowanego projektu (hasło bazy) i uprawnienia administratora repozytorium.
**Estimated effort:** około 3 do 4 sesji w 6 fazach, z dwiema akcjami autora (fazy 1 i 6) oraz zatwierdzeniami po fazach.

## Open Risks & Assumptions

- Zakładamy, że `migration list --linked` czyta historię nieinteraktywnie z hasłem w zmiennej środowiska; faza 1 to potwierdza albo zatrzymuje fazę 2.
- Produkcja może nie mieć migracji `20261207120000`; wtedy każdy zapis grafiku na niej kończy się „Nie udało się zapisać”. Decyzja o `db push` należy do autora.
- Zwykłe `npx wrangler deploy` omija bramkę; przed tym chroni tylko nawyk i dokumentacja.
- Hook podnosi czas każdego commitu o około 25 s (jeden pomiar).

## Success Criteria (Summary)

- Test bramki wywraca się, gdy wymusić pusty zbiór brakujących wersji, a bramka bez poświadczeń kończy się „nie sprawdzono”.
- Job `e2e` jest zielony na PR i na `master`, a po zepsutym oczekiwaniu czerwony z artefaktem.
- `git commit` ze staged błędem ESLint jest odrzucony po `npm run prepare`.
- `gh api` zwraca `["access","ci","e2e","smoke"]` jako wymagane sprawdzenia `master`.
