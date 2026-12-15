# Kompletna macierz dostępu Implementation Plan

## Overview

Etap 3 planu testów (ryzyko #4): każda rola dostaje dokładnie to, co powinna, a nowa trasa, plik publiczny lub obiekt bazy bez zadeklarowanego dostępu wywraca test. Po drodze zamykamy potwierdzone obejście bramki, przez które router Astro uruchamia inną trasę niż ta, którą ocenił middleware.

## Current State Analysis

- **Bramka:** `decideAccess` dostaje `context.url.pathname` (`src/middleware.ts:21-25`), czyli ścieżkę, którą Astro zdekodowało i znormalizowało. Anonim uruchamia 8 tras `[id]` planisty (`research.md` §1). Dziś bez odczytu i zapisu, bo takie `id` nie jest UUID.
- **Oczekiwania tras:** ręczne listy w `src/lib/services/access.test.ts` i kroki `scripts/smoke.mjs`. Nowy plik w `src/pages` ani nowa metoda nie wywracają żadnego testu.
- **Baza:** 10 tabel z RLS, widok `schedule_summaries`, 30 polityk, 10 funkcji RPC i 6 triggerowych. Domyślne uprawnienia lokalnej bazy otwierają każdy nowy obiekt dla `anon` i `authenticated`.
- **Testy:** `npm test` działa w workerd bez bazy (`.github/workflows/ci.yml:22`). Lokalny Supabase ma tylko job `smoke` (`ci.yml:28-66`), który zużywa prawie cały limit logowań (`scripts/smoke.mjs:14268-14269`, `supabase/config.toml:205`).
- **Trasa zaproszenia:** jedyna z kluczem service-role, nie sprawdza roli sama (`src/pages/api/employees/[id]/invite.ts:27-32`).

## Desired End State

- Żądanie z zakodowaną ścieżką dostaje tę samą odmowę co zwykłe: `401` dla anonima, `403` dla roli bez dostępu.
- `npm test` czerwienieje po dodaniu strony, endpointu lub metody bez wpisu w deklaracji tras.
- `npm run test:access` (lokalny Supabase, potem CI) czerwienieje po dodaniu pliku publicznego, relacji, funkcji, polityki, triggera, publikacji, bucketa lub wystawionego schematu bez deklaracji, po zmianie grantu, kolumny lub warunku polityki oraz gdy którakolwiek komórka zachowuje się inaczej, niż zadeklarowano.

### Key Discoveries:

- `context.request.url` to surowy adres; Astro dekoduje tylko własną kopię (`node_modules/astro/dist/core/fetch/fetch-state.js:212-216`). Ścieżka z `%` jest w `access.ts:41` domyślnie tylko dla planisty.
- Decyzja po `context.routePattern` odpada: `500.astro` renderuje się przez middleware z `routePattern` `/500` i pierwotnym żądaniem (`node_modules/astro/dist/core/errors/default-handler.js:64-76`), więc anonim i pracownik zobaczyliby odmowę zamiast strony błędu.
- `signOut()` bez argumentów unieważnia wszystkie sesje konta (`src/pages/api/auth/signout.ts:7`).
- `POST /api/auth/signin` pyta Auth także przy pustych polach (`src/pages/api/auth/signin.ts:45`).
- Astro odrzuca `403` żądanie inne niż GET bez nagłówka `Origin` i z formularzowym lub pustym `content-type`, zanim zadziała middleware.
- `supabase db query --local --output-format json` zwraca samą tablicę wierszy, a pod agentem obiekt z polem `rows`.
- Smoke oczekuje `403` dla pracownika na `/%70lanner` (`scripts/smoke.mjs:11473`); po zmianie bramki zostaje to prawdą.
- Wzorce do skopiowania: strażnik lokalnej bazy (`scripts/local-supabase.mjs`), przedrostki i sprzątanie (`e2e/support/database.ts`), odmowy z kodem i komunikatem (`scripts/smoke.mjs:461-511`), serwer na lokalnej bazie (`scripts/e2e-server.mjs`).

## What We're NOT Doing

- Żadnych migracji, zmian grantów ani polityk. Znaleziona dziura w bazie to raport dla autora, nie cicha poprawka.
- Nie odbieramy `EXECUTE` funkcjom triggerowym; deklarujemy je jako niewywoływalne.
- Nie sprawdzamy ustawień hostowanego projektu (granty domyślne, Data API, `pg_graphql`, buckety): etap 4 i ryzyko #5.
- Nie usuwamy ani nie przenosimy kroków smoke testu, mimo że część sond je powtarza (decyzja autora: sondy dla wszystkich komórek).
- Nie deklarujemy uprawnień `service_role`.
- Nie testujemy przyjętych ryzyk z `test-plan.md` §7 i `CLAUDE.md` jako błędów.
- Bez zmian w interfejsie.

## Implementation Approach

Dwie deklaracje, jedna dla tras i jedna dla bazy, pisane z dokumentów (`prd.md`, `CLAUDE.md`, zamiar migracji), nie z tego, co dziś odpowiada kod. Kompletność sprawdza wyliczenie (pliki z dysku, obiekty z katalogu) porównane w obie strony. Zachowanie sprawdzają sondy z prawdziwymi sesjami ról. Czerwona komórka przy pierwszym przebiegu to znalezisko: implementacja zatrzymuje się i pyta autora, zamiast dopasować oczekiwanie. Po każdej fazie i jej kryteriach zatrzymanie na potwierdzenie autora przed następną.

## Critical Implementation Details

- **Kolejność sond i sesje:** sonda `signout` działa na osobnym koncie, bo unieważnia wszystkie sesje konta. Sesje ról loguje się raz na przebieg: limit to 30 logowań na 5 minut, także dla drugiego lokalnego przebiegu pod rząd.
- **Żądania zapisujące:** każde niesie nagłówek `Origin` aplikacji, inaczej `403` pochodzi od Astro, a nie od bramki.
- **Serwer na Windows:** zabicie procesu `e2e-server.mjs` nie zatrzymuje `astro preview`; po przebiegu trzeba zakończyć całe drzewo procesów i nie zostawić nic na porcie.
- **Skutki uboczne przebiegu:** jak przy e2e, przebudowuje `dist/` i zostawia `dist/server/.dev.vars` na lokalnej bazie bez klucza service-role. Lokalna baza ma dane autora: tylko własne wiersze z przedrostkiem, żadnego resetu.

## Phase 1: Bramka decyduje po ścieżce żądania

### Overview

Zamknięcie obejścia i druga warstwa w trasie zaproszenia.

### Changes Required:

#### 1. Ścieżka dla bramki

**File**: `src/lib/services/access.ts`

**Intent**: Bramka ma oceniać adres taki, jaki przyszedł, przed dekodowaniem przez Astro. Komentarz przy `UNSAFE_CHARS` mówi, dlaczego nie wolno jej podać `context.url.pathname`.

**Contract**: nowa czysta funkcja `requestPathname(requestUrl: string): string`, zwraca ścieżkę z zachowanym kodowaniem procentowym. `decideAccess` bez zmian sygnatury.

#### 2. Middleware

**File**: `src/middleware.ts`

**Intent**: Decyzja, przekierowania z `/` i strony logowania oraz wybór kształtu odmowy (`/api/`) korzystają z tej samej ścieżki żądania.

**Contract**: w middleware nie zostaje żadne użycie `context.url.pathname`.

#### 3. Trasa zaproszenia

**File**: `src/pages/api/employees/[id]/invite.ts`

**Intent**: Trasa z kluczem service-role sama odmawia każdemu poza planistą, zanim utworzy klienta admina.

**Contract**: pierwsza czynność handlera; rola inna niż `planner` dostaje `403 { "error": "forbidden" }` z `no-store`.

#### 4. Testy

**File**: `src/lib/services/access.test.ts`, `src/lib/route-tests/invite.test.ts` (nowy)

**Intent**: Przypadki z `research.md` §1 (`..%5C`, `%252e%252e`, cele publiczne i `any-role`) są tylko dla planisty; zwykłe ścieżki bez zmian. Test trasy woła handler z atrapą modułu `@/lib/supabase-admin`.

**Contract**: role `employee` i `null` dostają `403`, a fabryka klienta admina nie jest wywołana; `planner` przechodzi dalej. Atrapa przez `vi.mock` bez importowania modułu w teście (reguła `no-restricted-imports`). Gdyby moduł trasy nie dał się załadować w workerd, warunek roli trafia do czystej funkcji w `src/lib/services/invitation.ts` i jest testowany tam.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`
- Lint i typy przechodzą: `npm run lint`, `npx astro check`
- Build przechodzi: `npm run build`
- Na aplikacji zbudowanej z lokalną bazą (`node scripts/e2e-server.mjs`) anonimowe żądania z `research.md` §1 odpowiadają `401`
- Smoke test przechodzi na lokalnym stosie: `npm run smoke` (aplikacja z lokalnymi zmiennymi i kluczem service-role w `dist/server/.dev.vars`; `e2e-server.mjs` go tam nie kopiuje)

---

## Phase 2: Deklaracja tras i test kompletności

### Overview

Jedno miejsce, w którym każda trasa i metoda ma zadeklarowaną warstwę, i test w `npm test`, który porównuje je z plikami.

### Changes Required:

#### 1. Deklaracja

**File**: `src/lib/testing/access-routes.ts` (nowy)

**Intent**: Spisać wszystkie trasy z `src/pages` z warstwą dostępu i metodami, na podstawie `CLAUDE.md` i tabeli w `README.md:173-212`, nie z `access.ts`.

**Contract**: wpis na wzorzec trasy w zapisie Astro (`/employees/[id]`, `/api/schedules/[id]/assignments`, `/`), z polami `layer` (`public` | `any-role` | `planner`) i `methods` (strona: `GET`). Typ aktorów: `anonymous`, `no_role`, `employee`, `planner`. Helper zamieniający wzorzec na przykładową ścieżkę z UUID. Bez importów `astro:*`, żeby plik ładował się w workerd i w Node.

#### 2. Test kompletności

**File**: `src/lib/route-tests/access-matrix.test.ts` (nowy)

**Intent**: Nowy plik lub metoda bez wpisu i wpis bez pliku mają wywrócić test z nazwą brakującej trasy. Dla każdej trasy i aktora `decideAccess` zgadza się z zadeklarowaną warstwą.

**Contract**: lista plików z `import.meta.glob` po `/src/pages/**/*.{astro,ts}` (źródła przez `?raw`); metody endpointów z `export const`; każdy inny `export` w pliku endpointu poza `prerender` wywraca test. Dla każdej trasy z parametrem dodatkowo adresy z obejściem z §1 są tylko dla planisty. Nieznana ścieżka jest tylko dla planisty.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`
- Lint i typy przechodzą: `npm run lint`, `npx astro check`
- Próba czerwieni: tymczasowy plik w `src/pages` oraz usunięty wpis deklaracji wywracają test z nazwą trasy
- Próba czerwieni: otwarcie w `access.ts` istniejącej trasy planisty wywraca test

---

## Phase 3: Sondy HTTP tras

### Overview

Każda trasa i metoda odpytana każdą rolą na zbudowanej aplikacji, razem z próbami obejścia. Jedno polecenie: `npm run test:access`.

### Changes Required:

#### 1. Konfiguracja i polecenie

**File**: `vitest.access.config.ts` (nowy), `package.json`

**Intent**: Osobny zestaw w środowisku Node, którego `npm test` nie podejmuje.

**Contract**: `tests/access/**/*.test.ts`, bez równoległości plików, skrypt `test:access`.

#### 2. Serwer, konta i dane

**File**: `tests/access/support/` (nowy), `scripts/e2e-server.mjs`

**Intent**: Przebieg sam buduje i serwuje aplikację na lokalnej bazie, tworzy konta ról, loguje je przez aplikację i po sobie sprząta.

**Contract**: przed jakimkolwiek żądaniem `readLocalSupabaseEnv` dla `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. `e2e-server.mjs` przyjmuje port ze zmiennej środowiskowej (domyślnie 4322), przebieg używa własnego portu i przerywa, gdy coś już na nim odpowiada. Konta `access-<runId>-<aktor>@example.com`, wiersze `Access-<runId>-*`; sprzątanie tych przedrostków na początku i na końcu. Konto pracownika jest powiązane z wierszem `employees`.

#### 3. Oczekiwania i sondy

**File**: `src/lib/testing/access-routes.ts`, `tests/access/routes.test.ts`

**Intent**: Każda metoda każdej trasy dostaje żądanie, które niczego nie zmienia, i zapisany oczekiwany wynik dla każdego aktora. Brak wyniku dla którejś roli to błąd typu.

**Contract**: na metodę `request` (nieistniejący UUID, puste ciało) i `expect: Record<Actor, { status, error?, location? }>`. Komórki nieoczywiste, z `CLAUDE.md`: `GET /access-denied` odpowiada `401` anonimowi i `403` zalogowanym; `/` przekierowuje pracownika i planistę (konto bez roli zostaje), a `/auth/signin` każdego zalogowanego; `/api/my-absences` daje planiście własne `403 forbidden`; `POST .../invite` daje planiście `503 not_configured` (aplikacja testowa nie ma klucza service-role); `DELETE /api/absences/<nieistniejące>` daje planiście `200`; `/500` daje planiście `500`.

#### 4. Próby obejścia i powierzchnie poza `src/pages`

**File**: `tests/access/routes.test.ts`

**Intent**: Każda trasa z parametrem dostaje od ról bez dostępu adresy z zakodowaną ścieżką; sprawdzamy też `/_image`, `/_server-islands/x`, nieznaną ścieżkę i listę plików publicznych.

**Contract**: próby generowane z deklaracji (nowa trasa `[param]` dostaje je sama) i oczekują odmowy jak zwykły adres; zawartość `public/` równa zadeklarowanej liście.

### Success Criteria:

#### Automated Verification:

- Sondy tras przechodzą: `npm run test:access`
- Testy jednostkowe, lint i typy przechodzą: `npm test`, `npm run lint`, `npx astro check`
- Próba czerwieni: z przywróconym `context.url.pathname` w middleware próby obejścia są czerwone
- Po przebiegu nic nie nasłuchuje na porcie testu i nie zostają konta `access-` ani wiersze `Access-`

---

## Phase 4: Katalog bazy względem deklaracji

### Overview

Stan faktyczny katalogu lokalnej bazy porównany z deklaracją w obie strony.

### Changes Required:

#### 1. Odczyt katalogu

**File**: `tests/access/catalog.sql`, `tests/access/support/catalog.ts` (nowe)

**Intent**: Jedno zapytanie tylko do odczytu zwraca dokument JSON ze wszystkim, co decyduje o dostępie w wystawionych schematach.

**Contract**: relacje wszystkich rodzajów (także sekwencje i widoki zmaterializowane) z flagą RLS i `security_invoker`; uprawnienia `anon` i `authenticated`, także kolumnowe; funkcje z sygnaturą, typem wyniku, `security definer`, `EXECUTE`; triggery; polityki z `cmd`, rolami, `using`, `with check`; publikacje i buckety (bez założenia, że tabele Storage istnieją: CI startuje bez `storage-api`). Uruchamiane przez `supabase db query --local`; parser przyjmuje tablicę i obiekt z `rows`.

#### 2. Deklaracja i test

**File**: `tests/access/database-declaration.ts`, `tests/access/database-catalog.test.ts` (nowe)

**Intent**: Niezadeklarowany obiekt, brakujący obiekt i każda różnica wywracają test z czytelnym wskazaniem.

**Contract**: uprawnienie to brak, cała tabela albo lista kolumn; dla `employees` i `absences` zadeklarowana jest pełna lista kolumn, dla funkcji pełny typ wyniku (kolumny `my_schedule`). Warunki polityk w pełnej treści, porównywane po normalizacji białych znaków. 6 funkcji triggerowych oznaczone jako `trigger` (`EXECUTE` jest, wywołać się nie da). Schematy z `[api] schemas` w `supabase/config.toml` równe zadeklarowanym. Postać warunków zależy od `search_path` sesji: ma być ta sama lokalnie i w CI.

### Success Criteria:

#### Automated Verification:

- Test katalogu przechodzi: `npm run test:access`
- Lint i typy przechodzą: `npm run lint`, `npx astro check`
- Próba czerwieni: usunięta relacja, zmieniony warunek polityki i dodana kolumna w deklaracji dają czytelne błędy

---

## Phase 5: Sondy zachowania w bazie

### Overview

Każdy obiekt × operacja × aktor przez PostgREST z prawdziwym tokenem. Aktorzy: `anonymous`, `no_role` (z powiązanym wierszem), `employee` (powiązany), `employee_unlinked`, `planner`.

### Changes Required:

#### 1. Dane sond

**File**: `tests/access/support/fixtures.ts` (nowy)

**Intent**: Dane, przy których „nic nie widać” nie może wynikać z pustej tabeli ani z innego warunku niż rola.

**Contract**: wiersz pracownika A (konto `employee`), B (bez konta, „cudze dane”), C (powiązany z `no_role`); zmiana; szkic z obsadą, składem i przypisaniem; zatwierdzony grafik z zapisem i migawkami, z A i C w składzie i z przypisaniami (żeby `my_schedule` miało co ukryć przed `no_role`); nieobecności A, B i C, w tym oczekujący wniosek A i B. Tworzone kluczem service-role z przedrostkiem `Access-`.

#### 2. Oczekiwane zachowanie i przepisy

**File**: `tests/access/database-declaration.ts`, `tests/access/database-recipes.ts` (nowy)

**Intent**: Wpis każdego obiektu w deklaracji dostaje oczekiwany wynik dla każdej operacji i aktora; przepis mówi, jakim żądaniem to sprawdzić.

**Contract**: wyniki relacji: brak grantu (`42501`), ukryte (0 wierszy), odrzucone przez RLS (`42501`), tylko własne, wszystko, kod triggera (`PT409`, `PT429`). Wyniki funkcji: brak `EXECUTE`, kod z ciała, wynik. `Record` po nazwach relacji i funkcji, więc brak przepisu to błąd typu. Ładunek zapisu jest poprawny dla roli, której wolno (odmowa wynika tylko z roli). Funkcje planisty sondowane nieistniejącym id (`PT404` dla planisty, `42501` dla innych), a `decide_leave_request` dodatkowo prawdziwym wnioskiem dla ról bez prawa.

#### 3. Test

**File**: `tests/access/database-behaviour.test.ts` (nowy)

**Intent**: Uruchomić przepisy i sprawdzić przyczynę, nie klasę statusu.

**Contract**: po każdej odmówionej próbie zapisu odczyt service-role potwierdza brak zmiany; dozwolone zapisy działają na wierszach jednorazowych; „tylko własne” sprawdza i wiersz własny, i cudzy.

### Success Criteria:

#### Automated Verification:

- Sondy zachowania przechodzą: `npm run test:access`
- Lint i typy przechodzą: `npm run lint`, `npx astro check`
- Próba czerwieni: z tymczasową polityką `select using (true)` na `shifts` w lokalnej bazie test zachowania i test katalogu są czerwone, a po jej usunięciu zielone
- Po przebiegu nie zostają wiersze `Access-` ani konta `access-`

---

## Phase 6: CI i dokumentacja

### Overview

Bramka „local + CI” z `test-plan.md` §5 i przepis na dodawanie nowego obiektu.

### Changes Required:

#### 1. Job CI

**File**: `.github/workflows/ci.yml`

**Intent**: Osobny job z własnym lokalnym Supabase, żeby nie dzielić limitu logowań ze smoke testem.

**Contract**: job `access`: CLI 2.117.0, `supabase start` z tą samą listą wykluczeń co `smoke`, trzy zmienne z `supabase status -o env`, `npm run test:access`, na końcu `supabase stop --no-backup`. Bez sekretów repozytorium.

#### 2. Dokumentacja

**File**: `context/foundation/test-plan.md`, `CLAUDE.md`

**Intent**: Następny autor wie, co zadeklarować przy nowej trasie, tabeli, funkcji, polityce i pliku publicznym.

**Contract**: §6.4 zastępuje „TBD” przepisem; §6.6 notatka o etapie 3; wiersz warstwy w §4; `CLAUDE.md`: `npm run test:access` w Commands (wymagania i skutki uboczne), bramka po ścieżce żądania w Auth flow, kontrola roli w trasie zaproszenia, obowiązek deklaracji. Statusu etapu w §3 nie zmieniamy (robi to `/10x-test-plan`).

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`
- Pełny przebieg lokalny przechodzi: `npm test`, `npm run test:access`

#### Manual Verification:

- Po wypchnięciu gałęzi job `access` i pozostałe joby CI przechodzą na PR
- Po wdrożeniu anonimowe wejście na `/employees/..%5C..%5Cauth%5Csignin` na produkcji pokazuje „Brak dostępu”

---

## Testing Strategy

### Unit Tests:

- `requestPathname` z adresami z obejściem i zwykłymi (w tym z zapytaniem i końcowym `/`).
- Kompletność deklaracji tras i zgodność `decideAccess` z warstwami.
- Kontrola roli w trasie zaproszenia.

### Integration Tests:

- Sondy tras × metod × ról na zbudowanej aplikacji.
- Katalog bazy i sondy zachowania na lokalnym Supabase.

### Manual Testing Steps:

1. Jedno anonimowe wejście na adres z obejściem na produkcji po wdrożeniu (tylko odczyt).

## Performance Considerations

Nowy job CI działa równolegle do `smoke`, więc nie wydłuża kolejki jobów; `npm run test:access` wymaga buildu aplikacji, więc nie należy do pętli `npm test`.

## Migration Notes

Brak migracji i `db push`. Zmiana produktu to middleware i trasa zaproszenia, wdrażane zwykłym `npx wrangler deploy`. Zachowanie różni się tylko dla ręcznie zakodowanych adresów (np. `/%64ashboard` jest teraz tylko dla planisty).

## References

- Related research: `context/changes/testing-access-matrix/research.md`
- `context/foundation/test-plan.md` §2 (ryzyko #4), §3 etap 3, §6
- `context/foundation/prd.md:116,132-145`
- `scripts/smoke.mjs:461-511`, `scripts/e2e-server.mjs`, `e2e/support/database.ts`
- [Supabase changelog #45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Bramka decyduje po ścieżce żądania

#### Automated

- [x] 1.1 Testy jednostkowe przechodzą: `npm test` — ec49dba
- [x] 1.2 Lint i typy przechodzą: `npm run lint`, `npx astro check` — ec49dba
- [x] 1.3 Build przechodzi: `npm run build` — ec49dba
- [x] 1.4 Na aplikacji zbudowanej z lokalną bazą anonimowe żądania z research.md §1 odpowiadają 401 — ec49dba
- [x] 1.5 Smoke test przechodzi na lokalnym stosie: `npm run smoke` — ec49dba

### Phase 2: Deklaracja tras i test kompletności

#### Automated

- [x] 2.1 Testy jednostkowe przechodzą: `npm test` — bbc3c7b
- [x] 2.2 Lint i typy przechodzą: `npm run lint`, `npx astro check` — bbc3c7b
- [x] 2.3 Próba czerwieni: tymczasowy plik i usunięty wpis deklaracji wywracają test z nazwą trasy — bbc3c7b
- [x] 2.4 Próba czerwieni: otwarcie w access.ts istniejącej trasy planisty wywraca test — bbc3c7b

### Phase 3: Sondy HTTP tras

#### Automated

- [x] 3.1 Sondy tras przechodzą: `npm run test:access` — 091c9da
- [x] 3.2 Testy jednostkowe, lint i typy przechodzą: `npm test`, `npm run lint`, `npx astro check` — 091c9da
- [x] 3.3 Próba czerwieni: z przywróconym context.url.pathname próby obejścia są czerwone — 091c9da
- [x] 3.4 Po przebiegu nic nie nasłuchuje na porcie testu i nie zostają konta ani wiersze testu — 091c9da

### Phase 4: Katalog bazy względem deklaracji

#### Automated

- [x] 4.1 Test katalogu przechodzi: `npm run test:access` — 098e543
- [x] 4.2 Lint i typy przechodzą: `npm run lint`, `npx astro check` — 098e543
- [x] 4.3 Próba czerwieni: usunięta relacja, zmieniony warunek polityki i dodana kolumna dają czytelne błędy — 098e543

### Phase 5: Sondy zachowania w bazie

#### Automated

- [x] 5.1 Sondy zachowania przechodzą: `npm run test:access` — 7058538
- [x] 5.2 Lint i typy przechodzą: `npm run lint`, `npx astro check` — 7058538
- [x] 5.3 Próba czerwieni: tymczasowa polityka na shifts wywraca test zachowania i katalogu, po usunięciu są zielone — 7058538
- [x] 5.4 Po przebiegu nie zostają wiersze ani konta testu — 7058538

### Phase 6: CI i dokumentacja

#### Automated

- [x] 6.1 Lint przechodzi: `npm run lint` — 8a0fcb5
- [x] 6.2 Pełny przebieg lokalny przechodzi: `npm test`, `npm run test:access` — 8a0fcb5

#### Manual

- [x] 6.3 Po wypchnięciu gałęzi job access i pozostałe joby CI przechodzą na PR — 8a0fcb5
- [x] 6.4 Po wdrożeniu adres z obejściem na produkcji pokazuje „Brak dostępu” — 8a0fcb5
