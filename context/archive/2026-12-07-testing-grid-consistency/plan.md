# Spójność siatki obsadzania z bazą: plan implementacji

## Overview

Etap 1 z `context/foundation/test-plan.md` (ryzyko #1): planista nie zatwierdza ani nie traci tego, czego nie widzi. Powstaje infrastruktura e2e, a trzy miejsca, w których kod dziś tego nie spełnia, zostają poprawione: niepewny wynik zapisu, gubiony komunikat o odrzuconym kliknięciu i potwierdzenie usunięcia przypisań, które nie mówi, czego dotyczy.

## Current State Analysis

- Zatwierdzenie niewidzianego stanu jest już odrzucane: porównanie w trasie (`src/lib/shown-schedule.ts:21-40`) i drugie w SQL pod blokadami. Tu potrzebny jest tylko test.
- Kliknięcie w siatce przy każdym statusie innym niż 200 i przy wyjątku `fetch` cofa wpis i mówi „Nie udało się zapisać przypisania”, choć baza mogła zapisać (`src/components/hooks/useAssignments.ts:99-120`).
- Udane kliknięcie kasuje komunikat innego, nieudanego (`useAssignments.ts:115-116`), a komunikat nie nazywa wpisu.
- Zatwierdzenie po zerwanej odpowiedzi lub 500 mówi „Spróbuj ponownie” (`src/components/hooks/useApproval.ts:71-79`), choć grafik mógł zostać zatwierdzony.
- Generator już odróżnia „nie wiadomo” od odmowy i daje przycisk odświeżenia (`src/components/hooks/useGeneration.ts:44-64`).
- `save_schedule` przyjmuje samą flagę `p_confirm_removals`, liczy i kasuje w osobnych instrukcjach i nie blokuje `schedule_assignments` (`supabase/migrations/20261127084657_schedule_approval.sql:177-218`).
- Testów w przeglądarce nie ma. Vitest bierze tylko `src/**/*.test.ts` w workerd, bez DOM (`vitest.config.ts:17`).
- `.env` i `.dev.vars` głównego checkoutu wskazują na hostowaną bazę. Build kopiuje te wartości do `dist/server/.dev.vars`, a preview czyta kopię.

## Desired End State

Słownik wyniku zapisu, obowiązujący dla kliknięcia i zatwierdzenia:

- **zapisane**: status 200;
- **odrzucone** (na pewno nic nie zapisano): inny status poniżej 500 oraz 503 z kodem `not_configured` lub `rules_unavailable`;
- **niepewne**: wyjątek `fetch` albo każdy inny status od 500 w górę.

Zachowanie po etapie:

1. Po wyniku niepewnym strona czeka, aż żadne kliknięcie nie jest w locie (siatka wtedy nie przyjmuje kliknięć), i sprawdza, czy sama strona obsadzania odpowiada 200. Jeśli tak, przeładowuje się sama, bez notki.
2. Jeśli nie, pokazuje „nie wiadomo” i przycisk „Odśwież stronę”. Zatwierdzanie i generowanie są zablokowane do odświeżenia albo, dla kliknięcia, do udanego powtórzenia tego samego wpisu. Siatka działa.
3. Po odrzuconym kliknięciu wpis wraca do poprzedniego stanu, a komunikat z osobą, dniem i zmianą zostaje do udanego zapisu tego samego wpisu albo do odświeżenia.
4. Zapis grafiku, który usunąłby przypisania, wymaga potwierdzenia dokładnie tego zestawu. Każda zmiana zestawu (dodanie, usunięcie, podmiana przy tej samej liczbie) daje ponowne pytanie i nic nie zapisuje.
5. `npm run test:e2e` sprawdza cztery scenariusze na lokalnym stacku: utraconą odpowiedź kliknięcia, dwa kliknięcia w locie, zmianę w drugiej karcie i utraconą odpowiedź zatwierdzenia. Każdy asertuje ekran i bazę.

### Key Discoveries:

- Wzorzec komunikatu „nie wiadomo” istnieje w `useGeneration.ts:15-64`.
- `approve_schedule` blokuje wiersz grafiku, potem `schedule_staffing`, `schedule_employees`, `schedule_assignments`, `absences` (`20261127084657_schedule_approval.sql:269-290`). `save_schedule` musi trzymać tę samą kolejność.
- `POST` i `DELETE` przypisań są idempotentne (`src/pages/api/schedules/[id]/assignments.ts:17-19`), więc powtórzenie kliknięcia wyjaśnia niepewny wpis.
- `@cloudflare/vite-plugin` zapisuje zmienne do `dist/server/.dev.vars` w czasie builda, więc nadpisanie tej kopii po buildzie przestawia preview na lokalną bazę bez ruszania plików autora.
- `astro preview` pod agentem odłącza się w tło i ma plik blokady; `ASTRO_PREVIEW_BACKGROUND=1` i `--ignore-lock` to wyłączają (`node_modules/astro/dist/cli/preview/index.js:45-114`).
- Helperów z `scripts/smoke.mjs` nie da się zaimportować; wzorce do przepisania to blokada na nielokalną bazę (`:103-121`), konta (`:169-190`) i wywołania bazy (`:264-308`).

## What We're NOT Doing

- Bez zmian w generatorze: jego komunikat „nie wiadomo” i przycisk zostają, a ten stan nadal nie blokuje siatki ani zatwierdzania.
- Bez testów w przeglądarce dla utraconej odpowiedzi generatora i dla blokad między sekcjami.
- Bez zmiany komunikatów formularza grafiku: po zerwanej odpowiedzi zapisu istniejącego grafiku nadal mówi „Spróbuj ponownie”, bo ponowny zapis tej samej treści jest bezpieczny (także po potwierdzonym usunięciu: nie ma już czego usuwać).
- Trzy wąskie luki przyjęte przez autora 2026-12-07 (trafiają do §7 planu testów): `POST …/generated` sprawdza aktualność i zapisuje bez blokady; „Usuń wygenerowane” porównuje tylko liczbę; wyjście ze strony w trakcie zapisu.
- Bez notki po samoczynnym przeładowaniu (decyzja autora).
- Bez synchronizacji kart i bez numeru wersji przy pojedynczym kliknięciu.
- Bez podważania wcześniej przyjętych ryzyk (np. ręczne kliknięcie z nieaktualnej karty zostaje `generated`).
- Bez jsdom i testing-library; logikę do testów jednostkowych wydzielamy do `src/lib/services/`.
- Bez e2e w CI (etap 4 planu testów).

## Implementation Approach

Najpierw infrastruktura i test tego, co już działa, żeby sprawdzić samo narzędzie na zielonym kodzie. Potem w każdej poprawce test przed zmianą: czerwony z oczekiwanego powodu, potem zielony. Decyzje („czy to na pewno nie zapisało”, „które błędy zostają”) są czystymi funkcjami; kolejność zdarzeń Reacta i blokady zostają dla e2e.

## Critical Implementation Details

**Blokady w `save_schedule`.** Blokadę tabel bierze się po sprawdzeniu `PT404`/`PT423` (konto bez prawa do grafiku nie może jej wziąć) i w kolejności z `approve_schedule`; inna kolejność grozi zakleszczeniem z zatwierdzeniem innego grafiku.

**E2e nie może trafić na hostowaną bazę.** Trzy warstwy: odmowa przed buildem dla nielokalnego `SUPABASE_URL`, nadpisanie `dist/server/.dev.vars` po buildzie i logowanie przez aplikację świeżo utworzonym lokalnym kontem, bez którego żaden test nie rusza.

**Przeładowanie nie może urwać innego zapisu.** Sprawdzenie serwera i `location.replace` ruszają dopiero, gdy zbiór kliknięć w locie jest pusty.

## Phase 1: Infrastruktura e2e i test drugiej karty

### Overview

`npm run test:e2e` buduje aplikację, uruchamia ją przeciw lokalnemu Supabase i przechodzi pierwszy scenariusz: zatwierdzenie i generowanie z nieaktualnej karty są odrzucane.

### Changes Required:

#### 1. Zależność i konfiguracja

**File**: `package.json`, `playwright.config.ts`, `.gitignore`

**Intent**: Dodać Playwrighta jako jedyne nowe narzędzie etapu i jeden punkt wejścia do testów w przeglądarce.

**Contract**: devDependency `@playwright/test` (1.65.2 według planu testów; potwierdzić przy instalacji), skrypt `test:e2e`. Konfiguracja: `testDir: "e2e"`, tylko Chromium (`npx playwright install chromium` raz na maszynę), jeden worker, `baseURL` na porcie 4322, `webServer` z `reuseExistingServer: false`, projekt `setup` z logowaniem i `teardown` ze sprzątaniem. `.gitignore`: `test-results/`, `playwright-report/`, `blob-report/`, `e2e/.auth/`.

#### 2. Serwer dla testów

**File**: `scripts/e2e-server.mjs` (nowy)

**Intent**: Uruchomić zbudowaną aplikację, która na pewno czyta lokalną bazę.

**Contract**: Wymaga `SUPABASE_URL` i `SUPABASE_KEY`; kończy się błędem przed buildem, gdy host nie jest `127.0.0.1` ani `localhost`. Potem `astro build`, nadpisanie `dist/server/.dev.vars` dokładnie tymi dwiema wartościami i `astro preview --port 4322 --ignore-lock` z `ASTRO_PREVIEW_BACKGROUND=1`, na pierwszym planie, tak by Playwright mógł go zatrzymać. Nie wypisuje wartości kluczy.

#### 3. Dane, logowanie i sprzątanie

**File**: `e2e/support/`, `e2e/auth.setup.ts`, `e2e/cleanup.teardown.ts` (nowe)

**Intent**: Każdy scenariusz dostaje własny grafik i potrafi odczytać bazę niezależnie od ekranu.

**Contract**: Wymagane `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` z tą samą blokadą hosta. Konto planisty `e2e-<runId>@example.com`; pracownicy, zmiana i grafiki z przedrostkiem `E2E-` (inny niż `Smoke-`/`smoke-`). Dane tworzone tokenem planisty (`save_schedule` przez RPC), odczyty przypisań i statusu oraz sprzątanie kluczem service-role. Sprzątanie usuwa tylko własne przedrostki, w kolejności grafiki, potem pracownicy i zmiany, potem konta; bazy się nie resetuje (są w niej dane autora). Logowanie raz, przez aplikację, ze stanem sesji w `e2e/.auth/`. Grafik testowy: tydzień bez świąt, jedna zmiana 8-godzinna, dwie osoby, obsada z brakami (generator ma co dodać, a lista nie ma naruszeń krytycznych).

#### 4. Scenariusz drugiej karty

**File**: `e2e/second-tab.spec.ts` (nowy)

**Intent**: Utrwalić dzisiejszą ochronę przed zatwierdzeniem i generowaniem z nieaktualnego widoku.

**Contract**: Karta B zmienia przypisanie; w karcie A zatwierdzenie z potwierdzeniem daje komunikat `schedule_changed` z przyciskiem „Odśwież stronę”, a w bazie grafik zostaje szkicem. Po odświeżeniu A i kolejnej zmianie w B „Wygeneruj” w A daje tę samą odmowę, a w bazie nie ma wpisów `generated`. Przed pierwszym kliknięciem test czeka na hydratację wyspy (żadnego `astro-island[ssr]`).

#### 5. Próba przerywania żądań

**File**: `e2e/support/`

**Intent**: Sprawdzić przed fazą 2, jak wiernie odtworzyć „zapisane, ale odpowiedź zginęła”.

**Contract**: Helper wykonujący zapis na serwerze i odrzucający `fetch` w przeglądarce: `route.fetch()` + `route.abort()`. Jeśli Playwright na to nie pozwala, helper wykonuje to samo żądanie przez `page.request`, a żądanie przeglądarki przerywa.

### Success Criteria:

#### Automated Verification:

- `npm run test:e2e` przechodzi ze scenariuszem drugiej karty na lokalnym stacku
- Z `SUPABASE_URL` spoza `127.0.0.1`/`localhost` przebieg kończy się błędem przed buildem
- `npm run lint` i `npx astro check` przechodzą
- `npm test` przechodzi i nie podejmuje plików z `e2e/`

#### Manual Verification:

- Po wyłączeniu porównania w `src/lib/shown-schedule.ts` test drugiej karty czerwienieje (zmiana cofnięta)
- Po przebiegu w lokalnej bazie nie zostają wiersze ani konta testów e2e, a dane autora są nienaruszone

**Implementation Note**: Po tej fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie. Checkboxy są tylko w sekcji `## Progress`.

---

## Phase 2: Niepewne i odrzucone zapisy w siatce

### Overview

Siatka i zatwierdzanie przestają twierdzić, że nic się nie zapisało, gdy tego nie wiedzą, a błąd kliknięcia nie znika po cudzym sukcesie.

### Changes Required:

#### 1. Scenariusze przed zmianą

**File**: `e2e/uncertain-save.spec.ts`, `e2e/refused-click.spec.ts` (nowe)

**Intent**: Zapisać oczekiwane zachowanie i zobaczyć, że dzisiejszy kod go nie spełnia.

**Contract**: Każdy przypadek asertuje ekran i bazę.

- Utracona odpowiedź `POST` po zapisie: strona przeładowuje się sama, przycisk wciśnięty, wiersz w bazie.
- To samo dla `DELETE`: przycisk niewciśnięty, wiersza nie ma.
- 500 po zapisie (`route.fetch()` + `route.fulfill`): jak przy utraconej odpowiedzi.
- Utracona odpowiedź i nieosiągalna strona: komunikat „nie wiadomo” z nazwą wpisu, „Zatwierdź grafik” i „Wygeneruj” wyłączone; po przywróceniu sieci ponowne kliknięcie tego wpisu usuwa komunikat, włącza oba przyciski, a ekran zgadza się z bazą.
- Dwa kliknięcia w locie: oba wstrzymane, pierwsze dostaje 422 `unknown_reference` bez dojścia do serwera, potem drugie przechodzi. Komunikat pierwszego zostaje z osobą, dniem i zmianą; w bazie jest tylko drugie; udane powtórzenie pierwszego usuwa komunikat.
- Utracona odpowiedź zatwierdzenia po zapisie: strona przeładowuje się i pokazuje „Grafik zatwierdzony”, status w bazie `approved`.
- To samo przy nieosiągalnej stronie: „Nie wiadomo, czy grafik został zatwierdzony.”, zatwierdzanie wyłączone, żadnego „Spróbuj ponownie”.

Przechwytywanie sprawdzenia strony: trasa na adres strony obsadzania tylko dla `resourceType() === "fetch"`, żeby nie złapać nawigacji.

#### 2. Reguły wyniku zapisu

**File**: `src/lib/services/save-outcome.ts` i `save-outcome.test.ts` (nowe)

**Intent**: Jedna definicja „zapisane / odrzucone / niepewne” i reguł listy błędów kliknięć, testowana bez przeglądarki.

**Contract**: `classifySaveResponse(status, errorCode): "saved" | "refused" | "unknown"` według słownika z Desired End State. Czyste funkcje na liście błędów kliknięć (klucz wpisu, nazwa, komunikat, czy niepewny): dodanie lub zastąpienie dla klucza, usunięcie po kluczu, „czy jest jakiś niepewny”. Testy obejmują granice 499/500, oba kody 503 i 503 bez znanego kodu.

#### 3. Sprawdzenie serwera i przeładowanie

**File**: `src/components/hooks/useReconcile.ts` (nowy)

**Intent**: Wspólna reakcja kliknięcia i zatwierdzenia na wynik niepewny.

**Contract**: Stany: bez problemu, sprawdza, nieosiągalny. Po zgłoszeniu wyniku niepewnego czeka na brak kliknięć w locie, pobiera `/schedules/<id>/assign` (`cache: "no-store"`, limit 10 s) i tylko przy `response.ok` robi `window.location.replace` na ten adres; w przeciwnym razie przechodzi w „nieosiągalny”. Kolejne zgłoszenie sprawdza od nowa.

#### 4. Hooki siatki i zatwierdzania

**File**: `src/components/hooks/useAssignments.ts`, `src/components/hooks/useApproval.ts`

**Intent**: Zastąpić pojedynczy `error` listą błędów, a ścieżki „nie udało się” dla wyniku niepewnego sprawdzeniem serwera.

**Contract**: `toggle` dostaje też nazwę wpisu (taką jak `aria-label` przycisku). Sukces usuwa tylko błąd swojego klucza; `addGenerated` usuwa błędy kluczy, które dodaje. Wynik niepewny cofa wpis jak dziś, zapisuje błąd jako niepewny i zgłasza go do `useReconcile`. W `useApproval` wynik niepewny trzyma stan „w toku” na czas sprawdzenia, a przy nieosiągalnej stronie daje `{ message: "Nie wiadomo, czy grafik został zatwierdzony.", reload: true }`. Pozostałe mapowania statusów i komunikaty bez zmian.

#### 5. Widok

**File**: `src/components/schedules/AssignmentGrid.tsx`, `ApprovalSection.tsx`, `GenerationSection.tsx`

**Intent**: Pokazać komunikaty i zablokować to, co działałoby na niepewnej siatce.

**Contract**: Nad tabelą po jednym `ServerError` na błąd, w postaci „<nazwa wpisu>: <komunikat>”; dla niepewnego (strona nieosiągalna) „nie wiadomo, czy przypisanie się zapisało” i jeden przycisk „Odśwież stronę” (istniejący `Button`). Siatka ignoruje kliknięcia i ma `aria-disabled` w czasie sprawdzania. Zatwierdzanie i generowanie są wyłączone w czasie sprawdzania, przy niepewnym wpisie i po niepewnym zatwierdzeniu. Przy niepewnym wpisie powód brzmi „Nie wiadomo, czy ostatni zapis się powiódł. Odśwież stronę albo kliknij ten wpis ponownie.”, po niepewnym zatwierdzeniu obie sekcje używają swoich istniejących tekstów „Odśwież stronę, zanim spróbujesz…”. HTML renderowany po stronie serwera nie zmienia się (smoke porównuje tę stronę dokładnie).

### Success Criteria:

#### Automated Verification:

- Nowe scenariusze e2e są czerwone przed zmianą hooków z oczekiwanego powodu
- `npm test` przechodzi z testami `save-outcome`
- `npm run test:e2e` przechodzi w całości
- `npm run lint`, `npx astro check` i `npm run build` przechodzą
- `npm run smoke` przechodzi bez zmian w krokach strony obsadzania

#### Manual Verification:

- Z przeglądarką offline kliknięcie daje komunikat z osobą, dniem i zmianą oraz blokuje zatwierdzanie i generowanie
- Nowe komunikaty i przycisk da się obsłużyć klawiaturą, a fokus nie ginie po kliknięciu

**Implementation Note**: Po tej fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Potwierdzenie usuwania związane z zestawem

### Overview

Potwierdzenie przy zapisie grafiku dotyczy dokładnie tych przypisań, o których serwer powiedział, a między policzeniem i skasowaniem nic nie może dojść.

### Changes Required:

#### 1. Funkcja `save_schedule`

**File**: `supabase/migrations/20261207120000_save_schedule_removal_token.sql` (nowy)

**Intent**: Zastąpić flagę `p_confirm_removals` odciskiem zestawu i zamknąć lukę między liczeniem a kasowaniem.

**Contract**: `drop function` starej sygnatury i `save_schedule(p_schedule_id uuid, p_start_date date, p_label text, p_staffing jsonb, p_employee_ids jsonb, p_removal_token text)`, nadal `security invoker`, `set search_path = ''`, bez argumentów domyślnych, `execute` tylko dla `authenticated`. Reszta ciała jak w migracji S-08. Odcisk sprawdza się tylko, gdy jest co usuwać, więc powtórzony udany zapis przechodzi. Nowy fragment, po sprawdzeniu `PT404`/`PT423`:

```sql
lock table public.schedule_staffing, public.schedule_employees, public.schedule_assignments
  in share row exclusive mode;

select count(*),
       md5(string_agg(
         assignment.shift_id || '/' || assignment.day_offset || '/' || assignment.employee_id, ','
         order by assignment.shift_id, assignment.day_offset, assignment.employee_id))
into v_removed, v_token
from public.schedule_assignments as assignment
where assignment.schedule_id = v_schedule_id
  and (...warunek jak dziś...);

if v_removed > 0 and p_removal_token is distinct from v_token then
  raise sqlstate 'PT409' using message = 'Assignments would be removed',
    detail = v_removed::text, hint = v_token;
end if;
```

#### 2. Aplikacja

**File**: `src/lib/services/schedule.ts` (i `schedule.test.ts`), `src/lib/schedules.ts`, `src/pages/api/schedules/[id].ts`

**Intent**: Przenieść odcisk z bazy do formularza i z powrotem.

**Contract**: `classifySaveFailure(code, details, hint)` daje `removal_unconfirmed` z `removed` i `token`; `PT409` bez niepustego `hint` to `failed`. `saveSchedule(supabase, id, input, removalToken: string | null = null)`. `PUT` czyta z surowego ciała `removalToken` (tylko niepusty napis), nie czyta `confirmRemoval` i odpowiada 409 `{ error: "assignments_would_be_removed", removed, removalToken }`.

#### 3. Formularz grafiku

**File**: `src/components/hooks/useScheduleForm.ts`, `src/components/schedules/ScheduleForm.tsx`

**Intent**: Odesłać potwierdzony odcisk i powiedzieć, gdy pytanie wraca, bo zestaw się zmienił.

**Contract**: `PendingRemoval` ma `token` i znacznik „ponowne pytanie po potwierdzeniu”. Przy nim akapit ostrzeżenia dostaje zdanie „Przypisania zmieniły się od poprzedniego pytania. Sprawdź liczbę i potwierdź jeszcze raz.” (jeden napis). Odpowiedź 409 bez odcisku to zwykły nieudany zapis.

#### 4. Smoke

**File**: `scripts/smoke.mjs`

**Intent**: Dostosować istniejące kroki i dowieść przypadków z dwiema kartami na poziomie HTTP.

**Contract**: `saveScheduleArgs` przyjmuje odcisk (domyślnie `null`); potwierdzone zapisy biorą go z poprzedzającej odmowy. Nowe kroki: przypisanie dodane między 409 a potwierdzeniem daje ponowne 409 z nową liczbą i odciskiem, a baza jest bez zmian; podmiana jednego wpisu przy tej samej liczbie też daje 409; `confirmRemoval: true` nie potwierdza; aktualny odcisk daje 200. Wywołanie RPC ze starym `p_confirm_removals` nie znajduje funkcji.

### Success Criteria:

#### Automated Verification:

- `npx supabase migration up` stosuje migrację na lokalnej bazie bez resetu
- `npm test` przechodzi z nowymi przypadkami `classifySaveFailure`
- `npm run smoke` przechodzi z nowymi krokami zestawu
- `npm run test:e2e`, `npm run lint` i `npx astro check` przechodzą

#### Manual Verification:

- W dwóch kartach dodanie przypisania między pytaniem a potwierdzeniem daje ponowne pytanie z informacją o zmianie
- Dwa połączenia SQL: wstawienie przypisania czeka na zapis, a zapis i zatwierdzenie nie zakleszczają się

**Implementation Note**: Po tej fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Dokumentacja i plan testów

### Overview

Następna zmiana ma wiedzieć, jak uruchomić e2e, jak zachowuje się zapis i co zostało przyjęte jako ryzyko.

### Changes Required:

#### 1. Zasady projektu

**File**: `CLAUDE.md`

**Intent**: Opisać nowe polecenie i nowe zachowanie.

**Contract**: Sekcja Commands: `npm run test:e2e` (trzy zmienne z `supabase status -o env`, tylko lokalny stack, port 4322, przebudowuje `dist/` i zostawia `dist/server/.dev.vars` na lokalnej bazie, `npx playwright install chromium`). Data access: wynik niepewny i odrzucony w siatce i zatwierdzaniu; odcisk zestawu zamiast `confirmRemoval` / `p_confirm_removals`; `db push` przed wdrożeniem tej migracji. Opis smoke: nowe kroki.

#### 2. Plan testów

**File**: `context/foundation/test-plan.md`

**Intent**: Zamknąć etap 1 i zostawić przepis.

**Contract**: §3 status etapu 1; §4 wiersz e2e z narzędziem i wersją; §6.3 przepis (gdzie leżą testy, dane i przedrostki, przerywanie żądań, asercja na ekranie i w bazie, czekanie na hydratację); §6.6 notatka z etapu; §7 trzy przyjęte luki z datą 2026-12-07.

### Success Criteria:

#### Automated Verification:

- `npx prettier --check context/foundation/test-plan.md` przechodzi
- `CLAUDE.md` nie opisuje już `confirmRemoval` ani `p_confirm_removals` jako działającego mechanizmu

#### Manual Verification:

- §6.3 planu testów i sekcja Commands wystarczają, żeby uruchomić i dopisać test e2e

---

## Testing Strategy

### Unit Tests:

- `classifySaveResponse`: 200, 4xx, 499/500, 503 z `not_configured` i `rules_unavailable`, 503 bez kodu.
- Lista błędów kliknięć: sukces jednego klucza nie usuwa innych; niepewność znika razem z ostatnim niepewnym wpisem.
- `classifySaveFailure`: `PT409` z liczbą i odciskiem, bez odcisku, z zerem.

### Integration Tests:

- E2e: cztery scenariusze z Desired End State.
- Smoke: potwierdzenie usunięcia związane z zestawem.

Smoke potrzebuje aplikacji z lokalną bazą i kluczem service-role. W głównym checkoucie: `npm run build`, trzy lokalne wartości w `dist/server/.dev.vars`, potem `npm run preview` (albo worktree z lokalnym `.dev.vars`). Hooki pre-commit nie są zainstalowane, więc lint uruchamia się ręcznie.

### Manual Testing Steps:

1. Otworzyć obsadzanie, w DevTools włączyć offline, kliknąć zmianę: komunikat z nazwą wpisu, przyciski zatwierdzania i generowania wyłączone.
2. Wyłączyć offline, kliknąć ten sam wpis: komunikat znika, przyciski wracają.
3. W drugiej karcie dodać przypisanie w zmianie, którą pierwsza właśnie usuwa z grafiku i potwierdza: pytanie wraca z informacją o zmianie.

## Performance Considerations

Sprawdzenie serwera to jedno dodatkowe renderowanie strony obsadzania i tylko po wyniku niepewnym. Blokady tabel w `save_schedule` trwają tyle co zapis jednego grafiku; w tym czasie kliknięcia w innych grafikach czekają.

## Migration Notes

- `npx supabase db push` bezpośrednio przed wdrożeniem. Między nimi każdy zapis grafiku (także nowego) kończy się „Nie udało się zapisać”; nic się nie zapisuje i nic nie ginie.
- Formularz otwarty przed wdrożeniem nie potwierdzi usunięcia (pyta w kółko) do odświeżenia strony.
- Wycofanie kodu aplikacji wymaga też przywrócenia starej sygnatury z `20261127084657_schedule_approval.sql`.
- Lokalnie `npx supabase migration up`, nigdy `db reset`.

## References

- Research: `context/changes/testing-grid-consistency/research.md`
- Plan testów: `context/foundation/test-plan.md` (§2 ryzyko #1, §3 etap 1)
- Wzorzec „nie wiadomo”: `src/components/hooks/useGeneration.ts:39-64`
- Kolejność blokad: `supabase/migrations/20261127084657_schedule_approval.sql:269-290`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Infrastruktura e2e i test drugiej karty

#### Automated

- [x] 1.1 `npm run test:e2e` przechodzi ze scenariuszem drugiej karty na lokalnym stacku — 8d5cfa0
- [x] 1.2 Z `SUPABASE_URL` spoza `127.0.0.1`/`localhost` przebieg kończy się błędem przed buildem — 8d5cfa0
- [x] 1.3 `npm run lint` i `npx astro check` przechodzą — 8d5cfa0
- [x] 1.4 `npm test` przechodzi i nie podejmuje plików z `e2e/` — 8d5cfa0

#### Manual

- [x] 1.5 Po wyłączeniu porównania w `src/lib/shown-schedule.ts` test drugiej karty czerwienieje (zmiana cofnięta) — 8d5cfa0
- [x] 1.6 Po przebiegu w lokalnej bazie nie zostają wiersze ani konta testów e2e, a dane autora są nienaruszone — 8d5cfa0

### Phase 2: Niepewne i odrzucone zapisy w siatce

#### Automated

- [x] 2.1 Nowe scenariusze e2e są czerwone przed zmianą hooków z oczekiwanego powodu — 94edc49
- [x] 2.2 `npm test` przechodzi z testami `save-outcome` — 94edc49
- [x] 2.3 `npm run test:e2e` przechodzi w całości — 94edc49
- [x] 2.4 `npm run lint`, `npx astro check` i `npm run build` przechodzą — 94edc49
- [x] 2.5 `npm run smoke` przechodzi bez zmian w krokach strony obsadzania — 94edc49

#### Manual

- [x] 2.6 Z przeglądarką offline kliknięcie daje komunikat z osobą, dniem i zmianą oraz blokuje zatwierdzanie i generowanie — 94edc49
- [x] 2.7 Nowe komunikaty i przycisk da się obsłużyć klawiaturą, a fokus nie ginie po kliknięciu — 94edc49

### Phase 3: Potwierdzenie usuwania związane z zestawem

#### Automated

- [x] 3.1 `npx supabase migration up` stosuje migrację na lokalnej bazie bez resetu — d20691f
- [x] 3.2 `npm test` przechodzi z nowymi przypadkami `classifySaveFailure` — d20691f
- [x] 3.3 `npm run smoke` przechodzi z nowymi krokami zestawu — d20691f
- [x] 3.4 `npm run test:e2e`, `npm run lint` i `npx astro check` przechodzą — d20691f

#### Manual

- [x] 3.5 W dwóch kartach dodanie przypisania między pytaniem a potwierdzeniem daje ponowne pytanie z informacją o zmianie — d20691f
- [x] 3.6 Dwa połączenia SQL: wstawienie przypisania czeka na zapis, a zapis i zatwierdzenie nie zakleszczają się — d20691f

### Phase 4: Dokumentacja i plan testów

#### Automated

- [x] 4.1 `npx prettier --check context/foundation/test-plan.md` przechodzi — c25d244
- [x] 4.2 `CLAUDE.md` nie opisuje już `confirmRemoval` ani `p_confirm_removals` jako działającego mechanizmu — c25d244

#### Manual

- [x] 4.3 §6.3 planu testów i sekcja Commands wystarczają, żeby uruchomić i dopisać test e2e — c25d244
