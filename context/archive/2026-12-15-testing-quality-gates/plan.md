# Bramki jakości: CI, commit i wdrożenie Implementation Plan

## Overview

Etap 4 planu testów (ryzyko #5 i część przekrojowa): cztery bramki, które dziś są konwencją albo nie działają, stają się mechanizmami. e2e siatki obsadzania biegnie w CI jako osobny job, hook pre-commit naprawdę się uruchamia, polecenie `npm run deploy` zatrzymuje wydanie, gdy produkcji brakuje migracji z lokalnego katalogu, a lista kontrolna po wdrożeniu opisuje, co sprawdzić w hostowanym projekcie bez smoke testu. Na końcu `master` dostaje wymagane sprawdzenia. Nie zmieniamy aplikacji, bazy ani migracji.

## Current State Analysis

- **Wdrożenie** jest ręczne: `npm run build`, potem `npx wrangler deploy`. `package.json` nie ma skryptu `deploy` (`package.json:5-18`), a `README.md` w sekcji Deployment pomija migrację (`README.md:246-262`). Kolejność „najpierw `db push`, potem kod” jest tylko w `context/deployment/deploy-plan.md` i w `CLAUDE.md`.
- **CI** ma trzy joby: `ci`, `smoke`, `access` (`.github/workflows/ci.yml:10,28,73`). Joby `smoke` i `access` stosują wszystkie 17 migracji na świeżej bazie, więc dowodzą tylko tego. Żaden krok nie czyta stanu migracji hostowanego projektu.
- **Ochrona gałęzi:** `master` nie ma ochrony ani rulesetów (odczyt 2026-12-15), więc żaden job nie jest wymaganym sprawdzeniem.
- **e2e:** 10 testów w 3 plikach plus projekty `setup` i `cleanup` (`playwright.config.ts:21-29`); biegnie tylko lokalnie. Serwer buduje i serwuje `scripts/e2e-server.mjs` na porcie 4322.
- **Pre-commit:** `.husky/pre-commit` (`npx lint-staged`) nie działa: brak `prepare` w `package.json`, brak `core.hooksPath`, brak `.husky/_`. `lint-staged` ma ESLint na `ts/tsx/astro` i Prettier na `json/css/md` (`package.json:65-72`); Prettier zmieniłby dziś 65 z 148 śledzonych plików tych typów.
- **Stan produkcji** jest nieznany z repozytorium: `deploy-plan.md` kończy się na S-15 (2026-12-03) i nie wspomina migracji `20261207120000`. Działanie `migration list --linked` na 2.117.0 nie zostało sprawdzone na hostowanej bazie.

## Desired End State

- `npm run deploy` odmawia wydania (kod wyjścia 1), gdy w historii migracji produkcji brakuje którejś wersji z `supabase/migrations/`, a gdy historii nie da się odczytać, kończy się „nie sprawdzono” (kod 2), nigdy zielenią. Wersje obecne tylko na produkcji dają ostrzeżenie i nie blokują.
- CI ma czwarty job `e2e`, który po każdym pushu i PR uruchamia `npm run test:e2e` na lokalnym Supabase; po porażce przesyła ślady jako artefakt.
- Po `npm install` lub `npm ci` w checkoucie `git commit` uruchamia `lint-staged` (ESLint na `ts/tsx/astro`, Prettier na `json/css`).
- `context/deployment/release-checklist.md` opisuje kolejność wydania, odczyty tylko do odczytu po wdrożeniu, ustawienia panelu do porównania i miejsce na zapis wersji Workera.
- `master` wymaga zielonych `ci`, `smoke`, `access` i `e2e` (z obejściem dla administratora).
- Weryfikacja: testy jednostkowe bramki, próby czerwieni w trzech miejscach (test bramki, hook, job e2e), zielony przebieg wszystkich czterech jobów, odczyt `gh api` ochrony gałęzi.

### Key Discoveries:

- `supabase migration list --linked` to jedyne polecenie CLI 2.117.0, które „List local and remote migrations” i jest czytaniem; `db push --dry-run` nie wchodzi do bramki, bo nie wiadomo, czy dotyka sekretów vault (`research.md` §2).
- `tests/access/support/catalog.ts:89` pokazuje wzorzec uruchamiania CLI z `node_modules/supabase/dist/supabase.js` zamiast `npx` (Windows nie uruchomi pliku `.cmd` bez powłoki).
- `tests/access/support/database.ts:4` już importuje `scripts/local-supabase.mjs` z kodu TypeScript, więc test w `src/lib/` może importować czysty moduł `.mjs` ze `scripts/` (`allowJs` z `astro/tsconfigs/strict`).
- `eslint.config.js:167-173` lintuje `scripts/**/*.mjs` z wyłączonym `no-console`.
- Job `access` (`ci.yml:73-99`) to gotowy szablon: ta sama lista wyłączonych usług `supabase start`, trzy wartości przekazane tylko do jednego polecenia. W przebiegu 49496422839 trwał 137 s (`npm ci` 35 s, `supabase start` 70 s, testy 20 s).
- `forbidOnly: Boolean(process.env.CI)` jest już w `playwright.config.ts:18`; `reporter: list`, ślad `retain-on-failure` trafia do `test-results/` (w `.gitignore`).
- husky 9.1.7: worktree utworzony po instalacji dziedziczy `core.hooksPath`, ale bez własnego `.husky/_` commituje bez hooka i bez komunikatu (próba w tymczasowym repozytorium, `research.md` §5).
- `CLAUDE.md:29` opisuje hook jako działający, a `AGENTS.md:53` jako nieaktywny; po zmianie oba mają mówić to samo.

## What We're NOT Doing

- Żadnego smoke testu na produkcji i żadnego polecenia zapisującego w hostowanym projekcie. `npm run deploy` w weryfikacji tej zmiany nie jest uruchamiane (wdraża na produkcję); sprawdzamy `deploy:check`.
- `db push --dry-run` i `config push` nie wchodzą do bramki ani do listy kontrolnej jako kroki automatyczne.
- Bramka porównuje wersje, nie treść migracji: plik zmieniony po zastosowaniu, z tą samą wersją, przejdzie. Zapis w §7 planu testów.
- Żadnego jobu wdrożeniowego w CI i żadnych sekretów Supabase w GitHubie (decyzja autora: bramka lokalna). Zwykłe `npx wrangler deploy` omija bramkę; jest to udokumentowane, nie blokowane.
- Żadnego stałego skryptu, który uruchamia `catalog.sql` na hostowanej bazie (decyzja autora: jeden odczyt ręczny i lista kontrolna).
- Nie naprawiamy migracji `20261207120000` na produkcji, jeśli jej brakuje: to decyzja autora poza tym planem.
- Nie zmieniamy formatu istniejących 65 plików `md`, nie dodajemy `.prettierignore` i nie dodajemy `prettier --check` do CI.
- Nie podnosimy przypiętych wersji (`supabase/setup-cli` 2.117.0, akcje z Node 20) i nie dotykamy `retries` Playwrighta.
- Żadnych zmian w kodzie aplikacji, w `supabase/migrations/` ani w deklaracjach dostępu.

## Implementation Approach

Kolejność wynika z zależności. Faza 1 to próba na hostowanym projekcie wykonana przez autora, bo parser bramki ma opierać się na prawdziwym wyjściu CLI, nie na zgadywaniu; do jej zakończenia faza 2 nie startuje. Bramka to dwa pliki: czysty moduł porównujący wersje (testowalny w `npm test`) i cienki runner uruchamiający CLI. Faza 3 (e2e) i faza 4 (hook) są niezależne od bramki. Faza 5 zbiera dokumenty po wszystkich zmianach, więc opisuje to, co faktycznie powstało. Faza 6 to krok autora na końcu, bo wymagane sprawdzenie `e2e` musi najpierw raz zaświecić się zielono na `master`. Po każdej fazie zatrzymanie na potwierdzenie autora przed następną.

## Critical Implementation Details

- **Faza 2 zależy od wyniku fazy 1.** Format wyjścia `migration list` (tabela tekstowa albo JSON), sposób podania poświadczeń i kod wyjścia bez hasła wynikają z `spike.md`; implementer ich nie zgaduje. Jeśli próba pokaże, że polecenie w trybie nieinteraktywnym nie czyta historii (np. zawsze pyta o hasło mimo zmiennej), faza 2 zatrzymuje się i wraca do autora z wynikiem, zamiast projektować obejście.
- **Bramka nie uznaje za zgodne tego, czego nie umiała odczytać.** Pusty wynik, błąd CLI, przekroczenie czasu i niepoznany format dają kod 2. Pusty zbiór „brakujących” może wyniknąć tylko z rozpoznanego wyjścia.
- **Hasło tylko przez zmienną środowiska** (`SUPABASE_DB_PASSWORD`, o ile `spike.md` nie wskaże innej). Runner nie czyta stdin (żadnego pytania), nie drukuje środowiska, a przy wypisywaniu `stderr` CLI zastępuje wartość hasła znakami `***`.
- **Nazwa jobu `e2e` jest częścią kontraktu:** faza 6 wymaga sprawdzeń o nazwach `ci`, `smoke`, `access`, `e2e`.

## Phase 1: Próba na hostowanym projekcie (wykonuje autor, tylko odczyt)

### Overview

Zebranie prawdziwego wyjścia `migration list --linked`, stanu migracji `20261207120000` na produkcji i jednorazowego odczytu katalogu dostępu hostowanej bazy. Agent przygotowuje instrukcję i szkielet pliku, autor wykonuje polecenia i wkleja wyniki, agent czyści plik z danych wrażliwych i opisuje różnice.

### Changes Required:

#### 1. Zapis próby

**File**: `context/changes/testing-quality-gates/spike.md` (nowy)

**Intent**: Jeden dokument z gotowymi poleceniami i miejscami na wyniki, tak żeby faza 2 mogła zbudować parser na prawdziwym wyjściu, a lista kontrolna z fazy 5 na rzeczywistych różnicach hostowanego i lokalnego katalogu. Agent wpisuje do niego polecenia dla PowerShella i zapytania SQL; autor wkleja wyniki; agent usuwa z wyniku wszystko, co wygląda na hasło, adres projektu lub token.

**Contract**: Sześć sekcji w tej kolejności: (1) `npx supabase migration list --linked` z ustawionym `SUPABASE_DB_PASSWORD`: wyjście tekstowe i kod wyjścia; (2) to samo z `--output-format json` (czy CLI honoruje flagę dla tego polecenia) oraz kod wyjścia; (3) to samo bez hasła w środowisku i bez terminala (`< NUL`): komunikat i kod wyjścia, czy CLI pyta o hasło; (4) stan `20261207120000` na produkcji (jest albo brak); (5) jednorazowy odczyt `tests/access/catalog.sql` w SQL Editor hostowanego projektu i ten sam plik lokalnie (`npx supabase db query --local --file tests/access/catalog.sql --output-format json`), oba zapisane poza repozytorium, z podsumowaniem różnic po porównaniu obu dokumentów jednorazowym skryptem, którego się nie commituje; (6) wynik zapytania po `pg_default_acl` (schemat `public`) oraz `pg_extension`, `pg_publication_tables` i `storage.buckets` (ostatnie tylko jeśli tabela istnieje). Wszystkie polecenia i zapytania są tylko do odczytu.

### Success Criteria:

#### Automated Verification:

- `spike.md` ma sześć sekcji i nie zawiera tekstu przypominającego sekret: `Select-String` po `postgres://`, `eyJ`, `supabase.co` i `SUPABASE_DB_PASSWORD=` nie znajduje nic.

#### Manual Verification:

- Autor uruchomił `migration list --linked` w trzech wariantach, a wyjścia i kody wyjścia są w `spike.md`.
- `spike.md` mówi, czy migracja `20261207120000` jest na produkcji (jeśli jej nie ma, decyzja o `db push` należy do autora i jest poza tym planem).
- Autor wykonał jednorazowy odczyt katalogu i `pg_default_acl`, a różnice względem katalogu lokalnego są podsumowane w `spike.md`.

**Implementation Note**: Po tej fazie pauza: faza 2 startuje dopiero, gdy sekcje 1 do 3 mają prawdziwe wyjścia. Kolejność wierszy w Progress nie jest kolejnością wykonania: sprawdzenie pliku (1.1) wykonuje agent po tym, jak autor wypełni sekcje.

---

## Phase 2: Bramka migracji

### Overview

Czyste porównanie wersji, runner wołający CLI, test jednostkowy na wyjściu z fazy 1 i skrypty `deploy:check` oraz `deploy`.

**Adaptacja po fazie 1 (2026-12-15, `spike.md` sekcje 2 i 3):** poświadczeniem jest zapisane logowanie `supabase login` (albo zmienna `SUPABASE_ACCESS_TOKEN`), nie hasło do bazy. Skutki dla tej fazy: (a) runner nie sprawdza żadnej zmiennej z hasłem i nic w nim nie redaguje; (b) „nie sprawdzono” (kod 2) to kod wyjścia CLI inny niż 0, JSON z `_tag` równym `Error`, brak tablicy `migrations`, przekroczenie czasu i pusty katalog migracji; (c) CLI zawsze dostaje `--output-format json`, bo bez flagi wyjście zależy od tego, kto je uruchamia; (d) brakująca strona wiersza to pusty napis w `local` albo `remote`; (e) kryterium 2.3 sprawdzamy przy nieważnym logowaniu (`SUPABASE_ACCESS_TOKEN` ustawiony na fałszywą wartość tylko w tym poleceniu), a decyzja bramki jest czystą funkcją `evaluateGate` w `scripts/migration-gate.mjs`, więc test jednostkowy pokrywa też ścieżki, których nie da się wywołać bez produkcji. Tytuły wierszy w Progress bez zmian.

### Changes Required:

#### 1. Czyste porównanie

**File**: `scripts/migration-gate.mjs` (nowy)

**Intent**: Cała reguła bramki w funkcjach bez importów Node'a, żeby dało się ją testować w `npm test` i żeby wyjście, którego nie rozpoznano, nie mogło wyglądać jak „nic nie brakuje”.

**Contract**: trzy eksporty z typami w JSDoc. `localVersions(fileNames: string[]): string[]` zwraca posortowane czternastocyfrowe wersje z nazw pasujących do `^\d{14}_.+\.sql$` (inne nazwy pomija). `parseRemoteVersions(output: string): { ok: true; remote: string[] } | { ok: false; reason: string }` czyta wyjście w formacie zapisanym w `spike.md`; zwraca `ok: false` dla pustego tekstu, tekstu bez rozpoznanego nagłówka lub kształtu oraz dla niepoprawnego JSON-a; rozpoznany nagłówek bez wierszy daje `remote: []`. `compareMigrations(local: string[], remote: string[]): { missing: string[]; remoteOnly: string[] }`: `missing` to wersje lokalne nieobecne w `remote`, `remoteOnly` odwrotnie, oba posortowane i niezależne od kolejności wejścia.

#### 2. Runner

**File**: `scripts/predeploy-check.mjs` (nowy)

**Intent**: Uruchamia `supabase migration list --linked` tylko do odczytu, przekazuje wynik do czystych funkcji i zamienia go na kod wyjścia i krótki komunikat dla autora.

**Contract**: wywołanie CLI przez `process.execPath` i `node_modules/supabase/dist/supabase.js` (wzorzec z `tests/access/support/catalog.ts:61-94`), `stdin` ignorowane, limit czasu 60 s, ten sam katalog roboczy co repozytorium. Kolejność działań: (a) brak wymaganej zmiennej poświadczeń (nazwa z `spike.md`, domyślnie `SUPABASE_DB_PASSWORD`) kończy się kodem 2 i komunikatem „not checked: <zmienna> is not set”, bez uruchamiania CLI; (b) błąd CLI, przekroczenie czasu lub `ok: false` z parsera kończą się kodem 2 z przyczyną (`stderr` z hasłem zamienionym na `***`); (c) niepusty `missing` kończy się kodem 1 i wypisuje brakujące wersje oraz nazwy plików; (d) w przeciwnym razie kod 0, a niepusty `remoteOnly` jest wypisany jako ostrzeżenie. Komunikaty po angielsku, jak w pozostałych skryptach. Nic poza `migration list` nie jest wołane.

#### 3. Test jednostkowy

**File**: `src/lib/migration-gate.test.ts` (nowy)

**Intent**: Dowieść, że bramka wywraca się na brakującej migracji i nie przechodzi na wyjściu, którego nie rozumie; oczekiwane wartości pochodzą z reguły tego planu, nie z wyniku kodu.

**Contract**: import z `../../scripts/migration-gate.mjs`; fixture z prawdziwego wyjścia z `spike.md` (po oczyszczeniu, wersje i czasy). Przypadki: wszystkie wersje zastosowane; jedna lokalna wersja bez odpowiednika na produkcji; wersja tylko na produkcji (ostrzeżenie, `missing` puste); pusta historia produkcji przy niepustym katalogu lokalnym (wszystko brakuje); wyjście puste, wyjście z komunikatem błędu i wyjście nierozpoznane dają `ok: false`; nazwa pliku bez czternastocyfrowego przedrostka jest pomijana; wynik niezależny od kolejności wejścia (`expectDeterministic` z `src/lib/testing/determinism.ts`).

#### 4. Skrypty

**File**: `package.json`

**Intent**: Jedna komenda do wydania, która najpierw sprawdza migracje.

**Contract**: `"deploy:check": "node scripts/predeploy-check.mjs"` i `"deploy": "npm run deploy:check && npm run build && wrangler deploy"`. Bramka jest pierwsza, żeby czerwony wynik nie marnował budowania.

### Success Criteria:

#### Automated Verification:

- Test bramki przechodzi: `npm test -- src/lib/migration-gate.test.ts`
- Próba czerwieni: po wymuszeniu pustego `missing` w `compareMigrations` ten plik testowy jest czerwony; zmiana cofnięta (`git add` własnej pracy przed próbą, potem `git checkout -- scripts/migration-gate.mjs`)
- Bez zmiennej poświadczeń `node scripts/predeploy-check.mjs` kończy się kodem 2 i komunikatem „not checked”, bez uruchamiania CLI
- Całość przechodzi: `npm run lint`, `npx astro check`, `npm test`

#### Manual Verification:

- Autor uruchomił `npm run deploy:check` z hasłem wobec produkcji: kod wyjścia i wynik zgadzają się z `spike.md` (0 bez brakujących wersji albo 1 z dokładnie tą listą, którą pokazała próba)
- Autor potwierdza, że do wydań będzie używał `npm run deploy` (nieuruchamianego w tej fazie, bo wdraża)

**Implementation Note**: Po tej fazie pauza na potwierdzenie autora.

---

## Phase 3: e2e w CI

### Overview

Czwarty job w `ci.yml` z własnym lokalnym Supabase i artefaktem śladów przy porażce.

### Changes Required:

#### 1. Job `e2e`

**File**: `.github/workflows/ci.yml`

**Intent**: e2e siatki obsadzania biegnie na każdym pushu do `master` i na każdym PR, niezależnie od `smoke` i `access`, tak żeby awaria jednego jobu (np. start Dockera) nie zasłaniała wyniku drugiego, a czas ścienny wyznaczał najwolniejszy z równoległych jobów.

**Contract**: nowy job o identyfikatorze `e2e` po jobie `access`, `runs-on: ubuntu-latest`, `timeout-minutes: 20`. Kroki: checkout, `setup-node` (22, cache npm), `supabase/setup-cli@v1` w wersji 2.117.0 (z tym samym komentarzem o przypięciu), `npm ci`, `supabase start` z tą samą listą wyłączonych usług co w `access` i zapis `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY` do `supabase.env`, `npx playwright install --with-deps chromium`, uruchomienie `npm run test:e2e` z trzema wartościami w środowisku tego jednego polecenia (jak w `access`: żadnych sekretów repozytorium, żadnego `.env`), `actions/upload-artifact@v4` z `if: failure()` dla katalogu `test-results/` (nazwa artefaktu `e2e-test-results`, `if-no-files-found: ignore`, `retention-days: 7`) i `supabase stop --no-backup` z `if: always()`. Komentarz nad jobem mówi, że serwer buduje `scripts/e2e-server.mjs` na porcie 4322 i dlaczego job jest osobny.

### Success Criteria:

#### Automated Verification:

- Lokalnie `npm run test:e2e` przechodzi na lokalnym stosie (10 testów plus `setup` i `cleanup`), przed pushem
- Na PR job `e2e` kończy się `success`, a `ci`, `smoke` i `access` pozostają `success` (`gh run view <id> --json jobs`)
- Próba czerwieni w CI na tymczasowej gałęzi: jedno zepsute oczekiwanie e2e daje czerwony `e2e` i artefakt `e2e-test-results` z plikiem śladu (`gh run download`); gałąź usunięta po próbie
- Czas jobu `e2e` z trzech pierwszych zielonych przebiegów odczytany `gh run view` i zapisany do notatek fazy 5

#### Manual Verification:

- Autor akceptuje czas jobu `e2e` albo prosi o przeniesienie go do jobu `access`

**Implementation Note**: Po tej fazie pauza na potwierdzenie autora. Pierwszy zielony przebieg na `master` jest warunkiem fazy 6.

**Pomiar 3.4 (2026-12-15, PR #43, przebieg 49511266719, próby 1 do 3; próby 2 i 3 to ponowne uruchomienia samego jobu `e2e`):** czas jobu 159 s, 187 s i 227 s (mediana 187 s). Podział na kroki (zakres z trzech prób): `npm ci` 38 do 59 s, `supabase start` 70 do 88 s, instalacja Chromium 15 do 41 s, `npm run test:e2e` 19 do 23 s. W tym samym przebiegu pozostałe joby: `ci` 106 s, `smoke` 163 s, `access` 180 s. Próba czerwieni (PR #44, zamknięty, gałąź usunięta): `e2e` padł na zepsutej asercji `second-tab.spec.ts:30` (1 nieudany, 11 zaliczonych), a artefakt `e2e-test-results` (około 765 KB) zawierał `trace.zip` i `error-context.md`.

---

## Phase 4: Pre-commit

### Overview

Aktywacja hooka przez `prepare`, zawężenie `lint-staged` i poprawienie dwóch dokumentów, które dziś mówią o hooku coś innego.

### Changes Required:

#### 1. Aktywacja i zakres

**File**: `package.json`

**Intent**: Hook uruchamia się po `npm install` lub `npm ci` w danym checkoucie, a `lint-staged` nie przepisuje dokumentów `md`.

**Contract**: skrypt `"prepare": "husky"`; `lint-staged`: `*.{ts,tsx,astro}` → `eslint --fix` (bez zmian), `*.{json,css}` → `prettier --write` (usunięte `md`). `.husky/pre-commit` bez zmian.

#### 2. Opis w dokumentach

**File**: `CLAUDE.md` (wiersz 29) i `AGENTS.md` (wiersz 53)

**Intent**: Oba pliki opisują ten sam stan: hook działa w checkoucie, w którym uruchomiono instalację zależności; worktree bez instalacji commituje bez hooka i bez komunikatu; `md` nie jest formatowany przez hook; ESLint na kilku plikach to około 25 s (jeden pomiar).

**Contract**: zastąpienie dotychczasowego zdania o „runs eslint --fix … prettier --write on `*.{json,css,md}`” w `CLAUDE.md` i zdania „inactive until `npx husky` is run” w `AGENTS.md`.

### Success Criteria:

#### Automated Verification:

- Po `npm run prepare` `git config --get core.hooksPath` wypisuje `.husky/_`, a plik `.husky/_/pre-commit` istnieje
- Próba czerwieni: staged plik z błędem ESLint (tymczasowy `src/lib/hook-probe.ts`) jest odrzucony przez `git commit` (kod wyjścia niezerowy, żaden commit nie powstał); plik usunięty po próbie
- `npx lint-staged` na staged, poprawnej zmianie w pliku `.ts` kończy się kodem 0
- `npm run lint` przechodzi, a na PR job `ci` pozostaje zielony (`npm ci` z `prepare`)
- `git grep -n "inactive until" -- AGENTS.md` nic nie znajduje, a `CLAUDE.md` nie mówi już o formatowaniu `md` przez hook

#### Manual Verification:

- Najbliższy commit autora w głównym checkoucie uruchamia hook, a jego czas (około 25 s w jednym pomiarze) jest do przyjęcia

**Implementation Note**: Po tej fazie pauza. Od tego momentu commity w tym checkoucie przechodzą przez hook.

---

## Phase 5: Lista kontrolna wydania i dokumenty

### Overview

Dokument, który autor otwiera przy każdym wydaniu, i uzgodnienie wszystkich miejsc, które o wydaniu, CI i hooku mówią co innego.

### Changes Required:

#### 1. Lista kontrolna

**File**: `context/deployment/release-checklist.md` (nowy)

**Intent**: Jedno miejsce z kolejnością wydania, bramką przed nim, odczytami tylko do odczytu po nim i zapisem wyniku, oparte na wynikach fazy 1 zamiast na przypuszczeniach.

**Contract**: sekcje: (1) przed wdrożeniem: zielone `ci`, `smoke`, `access`, `e2e` na `master`; `npx supabase migration list --linked` i `npx supabase db push` (autor); `npm run deploy:check`; wydanie przez `npm run deploy`; czego nie robić (`npm run smoke` na produkcji, `config push` bez `config diff`); (2) po wdrożeniu: `npx wrangler deployments list` (zapis identyfikatora wersji, którego dziś brakuje przy S-11 do S-14), próbka `npx wrangler tail shiftly --format json`, przejście przez zmienioną funkcję na koncie testowym; (3) odczyty tylko do odczytu w SQL Editor: `pg_default_acl` (schemat `public`), `pg_extension`, `pg_publication_tables`, `storage.buckets` (jeśli istnieje) i `tests/access/catalog.sql` porównany z przebiegiem lokalnym; (4) ustawienia panelu do porównania: Auth (`otp_expiry` 86400, potwierdzanie e-maili, SMTP, `site_url` i adresy przekierowań, szablony z `supabase/templates/`), API (wystawione schematy `public` i `graphql_public`, `max_rows`, „Automatically expose new tables”); (5) „Znane różnice hostowany a lokalny” z `spike.md`, z datą odczytu; (6) szablon zapisu wydania (data, commit, wersja Workera, wynik `deploy:check`, wynik sprawdzeń); (7) wycofanie: `wrangler rollback` nie cofa schematu, po cofnięciu ostrzeżenie bramki o wersjach tylko na produkcji jest oczekiwane. Każde zapytanie SQL w dokumencie to czyste `select`.

#### 2. README i instrukcje dla agentów

**File**: `README.md` (sekcja Deployment), `CLAUDE.md` (Commands i CI), `AGENTS.md`

**Intent**: Żaden dokument nie podaje już wdrożenia jako „build i deploy” bez migracji ani nie mówi, że e2e jest poza CI.

**Contract**: `README.md`: `npm run deploy` jako polecenie wydania, migracja przed nim, link do listy kontrolnej. `CLAUDE.md`: w Commands dopisane `npm run deploy:check` i `npm run deploy` (z zastrzeżeniem, że `deploy` wdraża na produkcję i agent go nie uruchamia), zdanie „is not part of CI yet (stage 4 of the test plan)” zastąpione informacją o jobie `e2e`; sekcja CI: cztery joby, zdanie o tym, że zielone CI dowodzi świeżej bazy, a hostowany projekt sprawdza bramka i lista kontrolna. `AGENTS.md`: odwołanie do listy kontrolnej tam, gdzie opisuje CI.

#### 3. Plan testów

**File**: `context/foundation/test-plan.md`

**Intent**: Plan testów mówi to, co jest w repozytorium po etapie 4.

**Contract**: §4 (wiersz e2e: „w CI, job `e2e`”), §5 (e2e: local + CI; pre-commit: działa po instalacji; bramka migracji: `npm run deploy:check` w `npm run deploy`; ręczne sprawdzenie: `release-checklist.md`; nowy wiersz o wymaganych sprawdzeniach `master`), §6.3 (usunięte „poza CI do etapu 4”), §6.5 (przepis wydania zmiany z migracją zamiast „TBD”: kolejność, co bramka sprawdza i czego nie, co zrobić przy kodzie 1 i 2), §6.6 (notatka etapu 4: co powstało, czasy, wynik próby, ograniczenia), §7 (nowe wyjątki: zmieniona treść zastosowanej migracji, obejście bramki przez `npx wrangler deploy`, brak hooka w worktree bez instalacji, ręczny charakter listy po wdrożeniu), data „Last updated”. Wiersz etapu 4 w §3 zmienia się na `complete` dopiero w fazie 6.

#### 4. Dokument wdrożenia

**File**: `context/deployment/deploy-plan.md`

**Intent**: Historia wdrożeń zostaje, a nowe wydania idą według listy kontrolnej.

**Contract**: jedna notatka pod nagłówkiem wskazująca `release-checklist.md` jako obowiązującą kolejność dla kolejnych wydań.

### Success Criteria:

#### Automated Verification:

- Każde zapytanie SQL z listy kontrolnej wykonuje się na lokalnym stosie bez błędu (`npx supabase db query --local --file <plik>`); zapytanie o `storage.buckets` tylko jeśli ta tabela istnieje
- `npx prettier --check context/deployment/release-checklist.md` przechodzi
- `git grep` nie znajduje „not part of CI yet” w `CLAUDE.md`, „poza CI do etapu 4” w `test-plan.md` ani „TBD — see §3 Phase 4” w `test-plan.md`
- Każda ścieżka wymieniona w liście kontrolnej i w zmienionych dokumentach istnieje (`Test-Path`)
- `npm test` i `npm run lint` przechodzą

#### Manual Verification:

- Autor przeczytał listę kontrolną i potwierdza, że odpowiada temu, jak wydaje (kolejność, polecenia, co jest tylko odczytem)

**Implementation Note**: Po tej fazie pauza na potwierdzenie autora.

---

## Phase 6: Ochrona gałęzi `master` (wykonuje autor)

### Overview

Wymagane sprawdzenia, dopiero gdy `e2e` zaświeci się zielono na `master`: wcześniej nazwa sprawdzenia może nie być wybieralna.

### Changes Required:

#### 1. Polecenie ochrony

**File**: `context/deployment/release-checklist.md`

**Intent**: Dokładne polecenia do wykonania przez autora (zmiana ustawień repozytorium wychodzi poza kod, więc agent jej nie wykonuje) i do odczytu stanu po nim.

**Contract**: polecenie `gh api -X PUT repos/mactocz/astro/branches/master/protection` z ciałem JSON: `required_status_checks` z `strict: false` i `contexts: ["ci","smoke","access","e2e"]`, `enforce_admins: false`, `required_pull_request_reviews: null`, `restrictions: null`; polecenie odczytu `gh api repos/mactocz/astro/branches/master/protection --jq '.required_status_checks.contexts | sort'`; polecenie cofnięcia (`-X DELETE`). Uwaga o ryzyku: czerwony job spowodowany infrastrukturą (jak start Dockera w przebiegu 49482991296) blokuje scalenie do ponownego uruchomienia, a administrator może to obejść.

#### 2. Zapis w planie testów

**File**: `context/foundation/test-plan.md`

**Intent**: Stan ochrony i status etapu są zapisane tam, gdzie czyta je kolejny etap.

**Contract**: §3 wiersz etapu 4 → `complete`; §5 wiersz o wymaganych sprawdzeniach z datą; §6.6 jedno zdanie o stanie ochrony.

### Success Criteria:

#### Automated Verification:

- Po poleceniu autora `gh api repos/mactocz/astro/branches/master/protection --jq '.required_status_checks.contexts | sort'` zwraca `["access","ci","e2e","smoke"]`
- `test-plan.md` §3 pokazuje etap 4 jako `complete`, a §5 i §6.6 mają datę i stan ochrony

#### Manual Verification:

- Autor wykonał polecenie po pierwszym zielonym `e2e` na `master`
- Autor potwierdził w ustawieniach repozytorium cztery wymagane sprawdzenia i włączone obejście dla administratora

**Implementation Note**: Faza zamyka zmianę: dalej przegląd implementacji i archiwizacja.

---

## Testing Strategy

### Unit Tests:

- `src/lib/migration-gate.test.ts`: reguła bramki na fixturze z prawdziwego wyjścia CLI: komplet, brakująca wersja, wersja tylko na produkcji, pusta historia, wyjście nierozpoznane, niezależność od kolejności wejścia.
- Próba czerwieni po wymuszeniu pustego `missing`.

### Integration Tests:

- Job `e2e` w CI jest sam integracyjnym testem tej zmiany: przechodzi na PR i na `master`, a po zepsutym oczekiwaniu robi się czerwony z artefaktem.
- Hook: próba czerwieni ze staged plikiem z błędem ESLint.
- Runnera bramki nie testujemy przeciwko prawdziwej produkcji w CI (brak sekretów i zakaz dotykania produkcji przez agenta); sprawdza go autor ręcznie w fazie 2.

### Manual Testing Steps:

1. Autor wykonuje próbę z fazy 1 i wkleja wyniki.
2. Autor uruchamia `npm run deploy:check` z hasłem i porównuje wynik z próbą.
3. Autor przechodzi „Przed wdrożeniem” z listy kontrolnej przy najbliższym wydaniu i zapisuje wynik w szablonie.
4. Autor wykonuje polecenie ochrony gałęzi po pierwszym zielonym `e2e` na `master`.

## Performance Considerations

- Hook dodaje do każdego commitu około 25 s (jeden pomiar ESLint na 4 plikach, zimny start).
- Job `e2e` biegnie równolegle do pozostałych; jego czas jest nieznany do pierwszych przebiegów (limit startu serwera to 240 s, limit jobu 20 minut).
- Bramka ma limit 60 s na odczyt historii.

## Migration Notes

Żadnych migracji bazy. Bramka tylko czyta historię migracji produkcji; niczego tam nie zapisuje. Notatka pamięci projektu o nieaktywnym hooku (`pre-commit-hooks-not-installed`) staje się nieaktualna po fazie 4 i trzeba ją zaktualizować przy implementacji.

## References

- Related research: `context/changes/testing-quality-gates/research.md`
- Plan testów: `context/foundation/test-plan.md` (§2 ryzyko #5, §3, §5, §6.5)
- Szablon jobu: `.github/workflows/ci.yml:73-99`
- Wzorzec uruchamiania CLI: `tests/access/support/catalog.ts:61-94`
- Wzorzec importu `.mjs` z testu: `tests/access/support/database.ts:4`
- Strażnik lokalnej bazy: `scripts/local-supabase.mjs:13-28`
- Dotychczasowe kroki wdrożenia: `context/deployment/deploy-plan.md`

## Addendum (przegląd implementacji, 2026-12-15)

Faza 5 zmieniła też miejsca, których plan nie wymienił. Wszystkie zgadzają się z zamiarem planu (żaden dokument nie mówi, że e2e jest poza CI ani że wydanie to samo budowanie i wdrożenie):

- README, sekcja „Available Scripts”: linie `test:e2e`, `deploy:check` i `deploy`.
- README, sekcja o CI: z dwóch jobów na cztery.
- `AGENTS.md`: linia `test:e2e`.
- `CLAUDE.md`, sekcja Environment: linia „Deploy:”.
- `context/foundation/test-plan.md` §3: wiersz etapu 3 z `change opened` na `complete`.

Przegląd z 2026-12-15 (`reviews/impl-review.md`) doprowadził do poprawek wypisanych w `follow-ups/review-fixes.md`.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Próba na hostowanym projekcie (wykonuje autor, tylko odczyt)

#### Automated

- [x] 1.1 `spike.md` ma sześć sekcji i nie zawiera tekstu przypominającego sekret — 979aa27

#### Manual

- [x] 1.2 Autor uruchomił `migration list --linked` w trzech wariantach, a wyjścia i kody wyjścia są w `spike.md` — 979aa27
- [x] 1.3 `spike.md` mówi, czy migracja `20261207120000` jest na produkcji — 979aa27
- [x] 1.4 Autor wykonał jednorazowy odczyt katalogu i `pg_default_acl`, a różnice względem katalogu lokalnego są podsumowane w `spike.md` — 979aa27

### Phase 2: Bramka migracji

#### Automated

- [x] 2.1 Test bramki przechodzi: `npm test -- src/lib/migration-gate.test.ts` — 49fa884
- [x] 2.2 Próba czerwieni: po wymuszeniu pustego `missing` test bramki jest czerwony, zmiana cofnięta — 49fa884
- [x] 2.3 Bez zmiennej poświadczeń `node scripts/predeploy-check.mjs` kończy się kodem 2 i komunikatem „not checked”, bez uruchamiania CLI — 49fa884
- [x] 2.4 `npm run lint`, `npx astro check` i `npm test` przechodzą — 49fa884

#### Manual

- [x] 2.5 Autor uruchomił `npm run deploy:check` z hasłem wobec produkcji, a kod wyjścia i wynik zgadzają się z `spike.md` — 49fa884
- [x] 2.6 Autor potwierdza, że do wydań będzie używał `npm run deploy` — 49fa884

### Phase 3: e2e w CI

#### Automated

- [x] 3.1 Lokalnie `npm run test:e2e` przechodzi na lokalnym stosie przed pushem — 95a26f8
- [x] 3.2 Na PR job `e2e` kończy się `success`, a `ci`, `smoke` i `access` pozostają `success` — b895fb2
- [x] 3.3 Próba czerwieni w CI daje czerwony `e2e` i artefakt `e2e-test-results` z plikiem śladu, gałąź usunięta — b895fb2
- [x] 3.4 Czas jobu `e2e` z trzech pierwszych zielonych przebiegów odczytany i zapisany do notatek fazy 5 — b895fb2

#### Manual

- [x] 3.5 Autor akceptuje czas jobu `e2e` albo prosi o przeniesienie go do jobu `access` — b895fb2

### Phase 4: Pre-commit

#### Automated

- [x] 4.1 Po `npm run prepare` `core.hooksPath` to `.husky/_`, a plik `.husky/_/pre-commit` istnieje — b8ea03e
- [x] 4.2 Próba czerwieni: staged plik z błędem ESLint jest odrzucony przez `git commit`, plik próby usunięty — b8ea03e
- [x] 4.3 `npx lint-staged` na staged, poprawnej zmianie w pliku `.ts` kończy się kodem 0 — b8ea03e
- [x] 4.4 `npm run lint` przechodzi, a na PR job `ci` pozostaje zielony — b8ea03e
- [x] 4.5 `AGENTS.md` nie mówi już „inactive until”, a `CLAUDE.md` nie mówi o formatowaniu `md` przez hook — b8ea03e

#### Manual

- [x] 4.6 Najbliższy commit autora w głównym checkoucie uruchamia hook, a jego czas jest do przyjęcia — ec0399c

### Phase 5: Lista kontrolna wydania i dokumenty

#### Automated

- [x] 5.1 Każde zapytanie SQL z listy kontrolnej wykonuje się na lokalnym stosie bez błędu — cafc580
- [x] 5.2 `npx prettier --check context/deployment/release-checklist.md` przechodzi — cafc580
- [x] 5.3 `git grep` nie znajduje już trzech nieaktualnych zdań („not part of CI yet”, „poza CI do etapu 4”, „TBD — see §3 Phase 4”) — cafc580
- [x] 5.4 Każda ścieżka wymieniona w liście kontrolnej i w zmienionych dokumentach istnieje — cafc580
- [x] 5.5 `npm test` i `npm run lint` przechodzą — cafc580

#### Manual

- [x] 5.6 Autor przeczytał listę kontrolną i potwierdza, że odpowiada temu, jak wydaje — cafc580

### Phase 6: Ochrona gałęzi `master` (wykonuje autor)

#### Automated

- [x] 6.1 Po poleceniu autora wymagane sprawdzenia `master` to `["access","ci","e2e","smoke"]` — dcf85d6
- [x] 6.2 `test-plan.md` pokazuje etap 4 jako `complete`, a §5 i §6.6 mają datę i stan ochrony — dcf85d6

#### Manual

- [x] 6.3 Autor wykonał polecenie po pierwszym zielonym `e2e` na `master` — dcf85d6
- [x] 6.4 Autor potwierdził w ustawieniach repozytorium cztery wymagane sprawdzenia i obejście dla administratora — dcf85d6
