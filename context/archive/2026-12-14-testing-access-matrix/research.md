---
date: 2026-12-14T08:48:24+01:00
researcher: Claude Code
git_commit: d49edbb16945c60185fb40fcbb67b49cf0e9b11d
branch: master
repository: mactocz/astro
topic: "Kompletna macierz dostępu: co osiąga każda rola i jak test ma wywrócić się na niezadeklarowanym obiekcie lub trasie (etap 3 planu testów, ryzyko #4)"
tags: [research, testing, access-control, rls, supabase, middleware, smoke]
status: complete
last_updated: 2026-12-14
last_updated_by: Claude Code
---

# Research: Kompletna macierz dostępu (etap 3, ryzyko #4)

**Date**: 2026-12-14T08:48:24+01:00
**Researcher**: Claude Code
**Git Commit**: d49edbb16945c60185fb40fcbb67b49cf0e9b11d
**Branch**: master (kod produktu bez zmian lokalnych; niezatwierdzone są `context/foundation/test-plan.md` i folder tej zmiany)
**Repository**: mactocz/astro

## Research Question

Etap 3 z `context/foundation/test-plan.md` (§2, ryzyko #4; `change.md`): co dostaje anonim, konto bez roli, pracownik i planista (także wprost przez API bazy), co omija RLS, gdzie dziś są zapisane oczekiwania i jak zbudować test, który wywróci się na nowym obiekcie lub trasie bez zadeklarowanego dostępu. Plan każe podważyć „smoke pokrywa RLS” i „403 w aplikacji chroni dane”.

## Summary

1. **Bramka w middleware ocenia czasem inną ścieżkę niż ta, którą dostaje router.** Na zbudowanej aplikacji anonim uruchomił 8 tras planisty (4 strony `[id]` i 4 pliki API `[id]`), wpisując w miejsce `id` np. `..%5C..%5Cauth%5Csignin`. Dziś nie widać przez to odczytu ani zapisu danych: takie `id` nie jest UUID i kod kończy przed zapytaniem do bazy.
2. **Baza jest dziś zamknięta zgodnie z migracjami.** W katalogu lokalnej bazy `anon` nie ma uprawnień do żadnej z 11 relacji w `public` ani `EXECUTE` na żadnej z 10 funkcji RPC. Wyjątkiem jest `EXECUTE` na 6 funkcjach triggerowych, których PostgREST nie wystawia.
3. **Nowy obiekt jest domyślnie otwarty (lokalnie).** Nowa tabela, widok, funkcja lub sekwencja roli `postgres` w `public` dostaje pełne uprawnienia dla `anon` i `authenticated`, a RLS trzeba włączyć ręcznie. Ochrona to dziś pamięć autora migracji.
4. **Nie ma mechanizmu kompletności.** W `src`, `scripts`, `e2e` i `supabase` nic nie wylicza tras ani obiektów bazy (brak `import.meta.glob`, `pg_class`, `pg_proc`, `pg_policies`, `information_schema`). Oczekiwania to ręczne listy i kroki.
5. **Test da się zbudować bez nowych zależności:** trasy z listy plików w Vitest, baza z katalogu przez `supabase db query --local --output-format json` (sprawdzone lokalnie). Spis OpenAPI PostgREST się do tego nie nadaje, bo pokazuje tylko to, do czego rola ma uprawnienia.

## Detailed Findings

### 1. Rozjazd bramki i routera (potwierdzony)

Mechanizm: Astro dekoduje ścieżkę i tę postać dostaje router (`node_modules/astro/dist/core/fetch/fetch-state.js:212-214`), a potem przypisuje ją do `url.pathname`, które zamienia `\` na `/` i rozwija `..` (`:215-216`). Middleware decyduje po tej drugiej postaci (`src/middleware.ts:21-25`). Komentarz w `src/lib/services/access.ts:40` zakłada, że ścieżka nie jest „poprawiana”, ale dzieje się to przed bramką.

Próba: build z 2026-12-14 08:27 (ostatni commit w `src/middleware.ts`, `access.ts`, `src/pages` to `d20691f` z 2026-12-08), uruchomiony `wrangler dev` z kopii w katalogu tymczasowym, z lokalnym Supabase, żądania anonimowe.

| Żądanie                                                               | Odpowiedź                             | Znaczenie                          |
| --------------------------------------------------------------------- | ------------------------------------- | ---------------------------------- |
| `GET /employees/<uuid>` (kontrola)                                    | 401 „Brak dostępu”                    | bramka działa                      |
| `PUT /api/employees/<uuid>`, `DELETE /api/absences/<uuid>` (kontrola) | 401 `unauthenticated`                 | bramka działa                      |
| `GET /{employees,shifts,schedules,absences}/..%5C..%5Cauth%5Csignin`  | 404 „Nie znaleziono …” z samej strony | strona planisty się wykonała       |
| `GET /schedules/%252e%252e`                                           | 404 „Nie znaleziono grafiku”          | jak wyżej (bramka widzi `/`)       |
| `PUT /api/{employees,shifts,schedules,absences}/..%5Cauth%5Csignout`  | 404 `not_found`                       | handler planisty się wykonał       |
| `DELETE /api/{schedules,absences}/..%5Cauth%5Csignout`                | 404 `not_found`                       | handler planisty się wykonał       |
| `GET /schedules/..%5C..%5Cauth%5Csignin/assign`                       | 401                                   | trasa z przyrostkiem nie przecieka |

- **Dlaczego dziś bez wycieku:** 4 pliki API sprawdzają `isUuid` przed zapytaniem (`src/pages/api/employees/[id].ts:25`, `shifts/[id].ts:23`, `schedules/[id].ts:32,77`, `absences/[id].ts:27,59`), a 4 strony czytają przez funkcje, które dla nie-UUID zwracają `null` (`src/lib/employees.ts:88`, `shifts.ts:63`, `schedules.ts:159`, `absences.ts:203`). Poprawny UUID nie zmienia się przy normalizacji URL, więc tą drogą nie da się przenieść prawdziwego `id` (wniosek).
- **Trasy z przyrostkiem** (`/assign`, `approve`, `assignments`, `generated`, `versions`, `invite`, `decision`): żadna otwarta ścieżka tak się nie kończy (`access.ts:19-35`), więc dzisiejsza tabela ich nie otwiera. To zbieg okoliczności, nie zabezpieczenie.
- **Ryzyko na przyszłość:** nowa trasa z parametrem, który nie jest sprawdzany jako UUID (`[month]`, `[...path]`), byłaby otwarta każdemu.
- **Kto:** anonim przez cele publiczne (sprawdzone). Z kodu wynika, że pracownik także przez cele `any-role` (`access.ts:89-100`); nie próbowałem z sesją.
- **Test, który woła `decideAccess` na napisach, tego nie wykryje** (tak działa `access.test.ts`).
- Nie sprawdzone: czy brzeg Cloudflare normalizuje `%5C` przed Workerem. Produkcji nie dotykałem.

### 2. Baza: stan końcowy

Katalog lokalnej bazy (17 migracji zastosowanych, 2026-12-14) zgadza się z odczytem migracji: 10 tabel z RLS, widok `schedule_summaries` z `security_invoker=true`, 30 polityk (wszystkie `to authenticated`), 10 funkcji RPC, 6 funkcji triggerowych. Brak publikacji Realtime, bucketów i zainstalowanego `pg_graphql`.

Legenda: `—` brak uprawnienia (`42501`), `RLS` uprawnienie jest, ale żadna polityka nie pasuje (pusty wynik, zapis odrzucony lub 0 wierszy). S/I/U/D to select, insert, update, delete.

| Obiekt                                                                                            | anon | bez roli        | pracownik                                 | planista                                                      |
| ------------------------------------------------------------------------------------------------- | ---- | --------------- | ----------------------------------------- | ------------------------------------------------------------- |
| `employees`                                                                                       | —    | RLS             | S własny wiersz (wszystkie kolumny)       | S; I, U: 5 kolumn                                             |
| `shifts`                                                                                          | —    | RLS             | RLS                                       | S, I, U (cała tabela)                                         |
| `schedules`                                                                                       | —    | RLS             | RLS                                       | S; I, U: `start_date`, `label`; U tylko szkic                 |
| `schedule_staffing`                                                                               | —    | RLS             | RLS                                       | S; I, D i U `required_count` w szkicu                         |
| `schedule_employees`, `schedule_assignments`                                                      | —    | RLS             | RLS                                       | S; I, D w szkicu                                              |
| `absences`                                                                                        | —    | RLS             | S własne; I, D własne z warunkami; U: RLS | S, I, U, D (wniosek urlopowy: `PT409` na U typu i dni oraz D) |
| `schedule_approvals` i 2 migawki                                                                  | —    | RLS             | RLS                                       | S                                                             |
| `schedule_summaries`                                                                              | —    | RLS             | RLS                                       | S                                                             |
| `current_app_role`, `is_planner`, `schedule_is_draft`                                             | —    | wykonuje        | wykonuje                                  | wykonuje                                                      |
| `save_schedule`                                                                                   | —    | RLS             | RLS                                       | tak                                                           |
| `approve_schedule`, `create_schedule_version`, `discard_schedule_version`, `decide_leave_request` | —    | `42501` z ciała | `42501` z ciała                           | tak                                                           |
| `my_schedule`, `mark_account_active`                                                              | —    | pusto / nic     | własne                                    | pusto / nic                                                   |

Kotwice polityk i grantów: `supabase/migrations/20261028085831_employees.sql`, `20261127084657_schedule_approval.sql`, `20261130120000_employee_absences.sql`, `20261201120000_vacation_requests.sql`, `20261202120000_vacation_decisions.sql`.

**Kolumny:** `SELECT` na `employees` i `absences` jest na całą tabelę, więc nowa kolumna w którejś z nich będzie widoczna dla pracownika w jego wierszach. Tak samo kolumna dodana do wyniku `my_schedule` (`20261129120000_schedule_versions.sql:199-257`).

**Obejścia RLS:**

- 6 funkcji `security definer`: 4 zapisujące dla planisty zaczynają od kontroli roli (`20261129120000:61-63,149-151`, `20261202120000:27-31`, `20261127084657:264-266`), `my_schedule` i `mark_account_active` filtrują po roli i `auth.uid()` w `WHERE`.
- Klucz service-role: w aplikacji używa go jedna trasa, `POST /api/employees/[id]/invite` (`src/lib/supabase-admin.ts`, ograniczenie importu `eslint.config.js:73-85`). **Trasa sama nie sprawdza roli** i polega wyłącznie na bramce; przed użyciem klienta admina czyta pracownika sesją, a RLS pozwala pracownikowi zobaczyć własny wiersz (`src/pages/api/employees/[id]/invite.ts:27-41`). Wniosek: przy błędzie w tabeli bramki pracownik mógłby wysłać zaproszenie lub reset na własnym wierszu. Rozjazd z §1 tej trasy nie sięga.
- Triggery i kaskady FK działają niezależnie od RLS; blokada wniosków urlopowych świadomie omija service-role (`CLAUDE.md`).

### 3. Co dostaje nowy obiekt

`pg_default_acl` lokalnej bazy: dla obiektów ról `postgres` i `supabase_admin` w `public` uprawnienia domyślne dają `anon`, `authenticated` i `service_role` wszystko na tabelach i sekwencjach oraz `EXECUTE` na funkcjach (funkcje dodatkowo dla `PUBLIC`). W migracjach nie ma `alter default privileges`; każdy obiekt robi `revoke` sam, a 6 funkcji triggerowych go nie ma. Widok bez `security_invoker` działa z prawami właściciela (`postgres` ma `bypassrls`).

**Hostowany Supabase może się różnić.** Zgodnie z [changelogiem Supabase #45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) od 2026-05-30 (nowe projekty) i 2026-10-30 (istniejące) nowe tabele roli `postgres` w `public` nie dostają domyślnie `select`, `insert`, `update`, `delete`, a sekwencje `usage`, `select`, dla `anon`, `authenticated` i `service_role`; istniejące tabele zachowują swoje granty; SQL z wpisu nie dotyczy funkcji. Czy objęło to projekt autora: nie sprawdzone. Skutki dla tego etapu:

- test nie może opierać się na domyślnych uprawnieniach platformy, ma czytać stan faktyczny;
- wyliczanie przez OpenAPI pominęłoby tabelę bez grantu dla roli, którą pytamy (`anon` widzi dziś w spisie tylko `/`; `service_role` 11 relacji i 10 funkcji);
- poza etapem (ryzyko #5): nowa tabela bez jawnego `grant` może działać lokalnie, a nie działać na hostingu.

CI: smoke czyta i usuwa dane kluczem service-role (`scripts/smoke.mjs:2261,8160`), żadna migracja nie nadaje nic tej roli, a przebieg na `HEAD` przeszedł (job `smoke`, 2 min 47 s), więc świeża baza CI też dostaje uprawnienia domyślne (wniosek).

### 4. Trasy

40 plików w `src/pages` (22 strony, 18 plików endpointów), 23 pary plik–metoda. Bramka to `decideAccess` (`access.ts:89-100`): domyślnie tylko planista; publiczne i `any-role` są w `OPEN_PATHS` (`:19-35`, nieeksportowane).

| Warstwa   | Ścieżki                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------ |
| publiczne | `/`, `/auth/signin`, `/auth/set-password`, `/access-denied`, `/api/auth/{signin,signout,set-password}` |
| any-role  | `/dashboard`, `/my-schedule`, `/my-absences`, `/api/my-absences`                                       |
| planista  | wszystkie pozostałe, w tym `/500` i nieznane ścieżki                                                   |

- Własną odmowę po roli ma w środku tylko `/api/my-absences` (`src/pages/api/my-absences/index.ts:31-32`). Strony `my-schedule` i `my-absences` pokazują planiście komunikat i nic nie czytają. Pozostałe trasy polegają na bramce i RLS.
- Poza `src/pages` są wbudowane `/_image` i `/_server-islands` (wniosek z manifestu: przechodzą przez middleware).
- Pliki statyczne omijają middleware (wniosek z `wrangler.jsonc:7-10` i adaptera): każdy plik w `public/` jest publiczny bez deklaracji. Dziś: `favicon.png`, `template.png`, `.assetsignore`.

### 5. Gdzie dziś są oczekiwania i czego brakuje

- `access.ts` i `access.test.ts` (ręczne listy ścieżek, bez metod), `README.md:173-212` (tabela tras), migracje, `scripts/smoke.mjs` (ręcznie pisane kroki, odmowy z kodem i komunikatem: `:461-511`).
- Nowy plik w `src/pages`, nowa metoda, nowa ścieżka w `OPEN_PATHS` ani nowy obiekt bazy nie wywracają dziś żadnego testu z powodu braku oczekiwania.

Luki smoke testu (przeszukane wywołania tabel, `rpc(`, `visit(noRole` i odpowiedzi 401/403; krok o nietypowej budowie mógł umknąć):

- `schedule_is_draft`: zero trafień w `smoke.mjs` dla czterech ról.
- `mark_account_active`: brak przypadku planisty.
- Zapisy anonima: brak m.in. I/U/D na `employees` i `shifts`, D na tabelach grafiku, I/U/D na widoku i tabelach zatwierdzeń.
- Konto bez roli: brak odmowy dla `POST /api/employees`, `PUT /api/employees/[id]`, `POST /api/shifts`, `PUT /api/shifts/[id]`, `DELETE /api/schedules/[id]`, `POST .../versions` oraz stron `/employees*`, `/shifts*`, `/schedules/[id]`.
- Część odmów tras sprawdza tylko status i typ treści (`smoke.mjs:11316-11347,11493-11529`).
- Zapytania PostgREST i RPC jako pracownik robi jedna sesja pracownika.

### 6. Jak test może wyliczać i gdzie ma działać

| Droga                                                              | Ocena                                                                                                             |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Trasy: `import.meta.glob` po `src/pages` i metody z `export const` | bez bazy, w `npm test`; `.astro?raw` już działa (`src/lib/ui-guard.test.ts:20-27`); samego `glob` nie uruchomiłem |
| Baza: `supabase db query --local --output-format json`             | działa lokalnie, bez nowych zależności; w CI nie sprawdzone (ta sama wersja CLI 2.117.0)                          |
| Baza: `supabase test db` (pgTAP 1.3.3 dostępne)                    | role symulowane w SQL; wymaga obrazu `pg_prove`, którego lokalnie nie ma                                          |
| Sterownik `pg`                                                     | nowa zależność; CI nie eksportuje `DB_URL` (`ci.yml:49`)                                                          |
| OpenAPI PostgREST                                                  | odrzucone (§3)                                                                                                    |

Ograniczenia:

- `npm test` w jobie `ci` działa bez bazy (`ci.yml:22`), więc testy bazy nie mogą leżeć w `src/**/*.test.ts` (`vitest.config.ts`); baza jest w jobie `smoke`.
- `src/middleware.ts:1` importuje `astro:*`, więc w Vitest nie załaduje się bez atrapy albo wydzielenia bramki do czystej funkcji.
- Limit 30 logowań na 5 minut (`supabase/config.toml:205`) jest wspólny ze smoke w tym samym jobie.
- Lokalna baza ma dane autora, a `.env` i `.dev.vars` wskazują na hostowaną: test tworzy własne wiersze i odmawia hosta innego niż lokalny (`scripts/local-supabase.mjs:13-28`).
- `e2e/support/database.ts` ma klientów service-role i planisty, bez pracownika i konta bez roli.

## Code References

- `src/middleware.ts:21-51` – decyzja i odmowa (JSON w `/api/`, inaczej `/access-denied`)
- `src/lib/services/access.ts:19-54` – tabela ścieżek i dopasowanie
- `src/lib/services/access.test.ts` – dzisiejsze oczekiwania tras
- `src/pages/api/employees/[id]/invite.ts:27-41` – service-role za samą bramką
- `scripts/smoke.mjs:461-511` – pomocniki odmów do skopiowania
- `.github/workflows/ci.yml:28-66` – job z lokalną bazą

## Architecture Insights

- Dwie warstwy (bramka i RLS) są niezależne; test ma sprawdzać obie osobno, bo §1 pokazuje, że „403 w aplikacji” może nie zadziałać, a wtedy zostaje RLS i walidacja `id`.
- Sam katalog (granty, polityki) dowodzi, że nic się nie zmieniło po cichu, ale nie zachowania. Zachowanie wymaga sondy z tokenem roli i kontroli pozytywnej (planista widzi wiersz, rola bez dostępu nie), inaczej pusta tabela udaje odmowę.
- Proponowany kształt dla planu: (1) deklaracja tras × metod × ról porównywana w obie strony z listą plików; (2) deklaracja obiektów bazy (RLS, `security_invoker`, `definer`, uprawnienia także kolumnowe, polityki z wyrażeniami) porównywana z katalogiem; (3) sondy zachowania generowane z deklaracji (2).

## Historical Context (from prior changes)

- `context/foundation/prd.md:116,132-145` – pracownik widzi tylko własne dane; źródło oczekiwań.
- `context/archive/2026-10-20-role-based-access/plan-brief.md:23-29` – domyślna odmowa, rola tylko z `app_metadata`.
- `context/archive/2026-11-30-employee-absence-report/reviews/impl-review.md:47-55` (F2, naprawione) – konto bez roli próbowało tylko tego, co odrzucał inny warunek; każda komórka ma izolować warunek roli.
- `context/archive/2026-11-05-weekly-schedule-draft/reviews/impl-review.md:70-78` (naprawione) – odmowa ma dowodzić przyczyny.
- Przyjęte ryzyka, których nie testować jako błędów: bezpośrednie `approve_schedule` ze skróconą listą wskazań, rola w tokenie nieaktualna do godziny, `grant update` na całe `shifts`, słabsze hasło przez bezpośrednie API, narastanie starych zgłoszeń, blokada wniosków nieobejmująca service-role (`CLAUDE.md`; `test-plan.md` §7; przeglądy `role-based-access` i `shift-dictionary`).

## Related Research

- `context/archive/2026-12-11-testing-silent-violations/research.md` – etap 2 (atrapa `fetch`, przepis §6.2; nie dowodzi RLS).

## Open Questions

Decyzje dla autora przed planem (z rekomendacją):

1. **Rozjazd bramki (§1): naprawić w tej zmianie?** Rekomendacja: tak, z testem. Kandydaci: decyzja po `context.routePattern` albo po surowej ścieżce `new URL(context.request.url).pathname` (znak `%` daje wtedy domyślną odmowę). Żadnego nie sprawdziłem. Osobno: czy trasa zaproszenia ma dodatkowo sprawdzać rolę.
2. **Granularność deklaracji:** tylko obiekt × operacja × rola czy także kolumny? Rekomendacja: także kolumny tam, gdzie czyta pracownik (`employees`, `absences`, wynik `my_schedule`).
3. **6 funkcji triggerowych:** zadeklarować jako niewywoływalne czy odebrać `EXECUTE` migracją? Rekomendacja: zadeklarować (migracja wymaga `db push` na produkcji).
4. **Sondy zachowania:** dla wszystkich komórek z deklaracji czy tylko dla luk smoke? Rekomendacja: generować z deklaracji (inaczej zostaje „pokryte to, o czym ktoś pamiętał”), a istniejących kroków smoke nie ruszać.

Nie sprawdzone: ustawienia hostowanego projektu (granty domyślne, Data API, Auth, buckety, `pg_graphql`), zachowanie §1 na Cloudflare i z zalogowaną sesją, `supabase db query` w CI, liczba logowań zużywana przez smoke.
