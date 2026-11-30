# Schedule new version Implementation Plan

## Overview

Wycinek S-12 (FR-021): planista tworzy z zatwierdzonego grafiku nową wersję (kopię jako szkic), poprawia ją i zatwierdza. Pracownik widzi tylko najnowszą zatwierdzoną wersję, a starsze widzi tylko planista. Dostarczamy linię wersji w bazie, dwie funkcje SQL (utworzenie i odrzucenie wersji), nową widoczność w `my_schedule`, dwie operacje API, zmiany na stronach planisty i w „Mój grafik”.

## Current State Analysis

- Baza nie zna wersji. Okres grafiku celowo nie jest unikalny (`supabase/migrations/20261106120157_schedules.sql:5-6`).
- Sesja planisty zapisuje w `schedules` tylko `start_date` i `label` (`supabase/migrations/20261127084657_schedule_approval.sql:22-23`), a zatwierdzonego grafiku nie zmienia (tamże, linie 44-81). Nikt nie usuwa grafików: nie ma polityki ani grantu `delete` (`20261106120157_schedules.sql:21-31`).
- Zatwierdzenie idzie jedną funkcją `approve_schedule`, która blokuje wiersz grafiku, zanim cokolwiek sprawdzi (`20261127084657_schedule_approval.sql:268-280`).
- `my_schedule` oddaje wszystkie zatwierdzone grafiki, w których składzie jest pracownik (`supabase/migrations/20261128120000_my_schedule.sql:18-53`). Dwa grafiki na te same dni pokazują się oba z uwagą (`src/lib/services/my-schedule.ts:87-142`, `src/pages/my-schedule.astro:51-53`).
- Lista planisty czyta widok `schedule_summaries` (`20261127084657_schedule_approval.sql:500-527`) i pokazuje status „Szkic” albo „Zatwierdzony dd.mm.rrrr” (`src/pages/schedules/index.astro:25-43`).
- Zatwierdzony grafik: strona obsadzania pokazuje migawkę i baner (`src/pages/schedules/[id]/assign.astro:45-59`, `:117-121`), strona edycji tylko komunikat (`src/pages/schedules/[id].astro:48-65`).
- Błędy zapisu grafiku tłumaczy `classifySaveFailure` (`src/lib/services/schedule.ts:331-370`), a trasa `PUT` w `src/pages/api/schedules/[id].ts:39-58`.
- Wzorce do powtórzenia: funkcja `security definer` z kontrolą roli jako pierwszą instrukcją (`approve_schedule`), trigger z kodem `PTxyz` (`supabase/migrations/20261127130000_employee_account_email_lock.sql:6-21`), usuwanie po dwustopniowym potwierdzeniu (`src/components/absences/DeleteAbsenceButton.tsx`).
- Twardy termin MVP to 2026-12-06 (`context/foundation/prd.md:14`), a wynik wdrożenia S-11 w `context/deployment/deploy-plan.md:347-352` jest pusty.

## Desired End State

Na stronie obowiązującego (najnowszego zatwierdzonego) grafiku planista klika „Utwórz nową wersję” i trafia na obsadzanie szkicu z tym samym okresem, etykietą, obsadą, składem i przypisaniami. Poprawia go i zatwierdza albo odrzuca. Przed zatwierdzeniem widzi, które zmiany ze słownika mają dziś inną nazwę lub godziny niż w obowiązującej wersji. Po zatwierdzeniu pracownicy widzą tylko nową wersję: osoba z jej składu z napisem, że grafik się zmienił, osoba usunięta jako kartę z informacją, że nowa wersja jej nie obejmuje. Planista widzi na liście wszystkie wersje z numerem, starsze ze statusem „Zastąpiony”, i otwiera je tylko do odczytu. Weryfikacja: testy jednostkowe, smoke (baza, trasy, strony, „Mój grafik”) i sprawdzenie na telefonie.

### Key Discoveries:

- Ukrywanie starej wersji musi być w SQL: osoba usunięta z nowej wersji nie dostałaby żadnego jej wiersza, więc filtr w aplikacji dalej pokazywałby stary tydzień.
- „Ten sam okres” to nie „ta sama linia wersji”: smoke ma dwa niezależne zatwierdzone grafiki na te same dni i oczekuje obu (`scripts/smoke.mjs:6590-6601`, `:6812-6881`).
- Kopia jest szkicem, więc liczy się na bieżących zmianach, etatach i nieobecnościach i może mieć krytyczne naruszenia, których oryginał nie miał.
- Smoke porównuje dokładne komórki listy (`scripts/smoke.mjs:1793-1811`, `:5871-5882`), dokładne kolumny widoku (`:1075-1097`) i funkcji (`:6706-6714`), wymaga zera `<input>` na zablokowanej stronie edycji (`:5884-5888`) i sprząta grafiki po etykiecie `Smoke-*` (`:9812`).
- `approvalBasis` bierze z grafiku tylko datę, obsadę i skład (`src/lib/services/approval.ts:71-72`), więc nowe pola typu `Schedule` nie zmieniają odcisku.
- `approve_schedule` migawkuje bieżące nazwy i godziny zmian (`supabase/migrations/20261127084657_schedule_approval.sql:472-477`), więc nowa wersja przejęłaby po cichu zmiany słownika zrobione po poprzedniej (FR-013, `context/foundation/prd.md:104`).

## What We're NOT Doing

- Sprawdzania odpoczynku i limitów na styku tygodni (roadmapa w wierszu S-08 przypisała to do S-12; decyzja autora 2026-11-29: poza zakresem).
- Łączenia istniejących grafików w serie. Poprawka zrobiona kiedyś jako osobny grafik zostaje niezależna i dalej daje dopisek o wspólnych dniach.
- Zmiany daty początkowej w wersji. Inny tydzień to nowy grafik.
- Kilku szkiców na serię, tworzenia wersji ze starszej (zastąpionej) wersji, cofania zatwierdzenia.
- Usuwania oryginalnych grafików i zatwierdzonych wersji (FR-018 odłożone). Usuwa się wyłącznie szkic o numerze 2 lub wyższym.
- Porównywania przypisań między wersjami i wyróżniania zmienionych dni. Szkic wersji wymienia tylko zmiany słownika, które mają dziś inną nazwę lub godziny.
- Powiadomień o nowej wersji.
- Osobnej strony historii, grupowania wersji na liście, zmiany kolejności listy i limitu 100 wierszy.
- Ograniczania wersji dla minionych tygodni: można je tworzyć jak dla przyszłych.
- Zmian w regułach, generatorze, `approve_schedule` i sygnaturze `save_schedule`.
- Nowych polityk RLS ani grantów na tabelach.

## Implementation Approach

Baza pilnuje linii wersji: żadna sesja nie zapisuje nowych kolumn, a jedyną drogą do utworzenia i odrzucenia wersji są dwie funkcje `security definer`. O tym, co widzi pracownik, rozstrzyga `my_schedule`, więc reguła obowiązuje także przy wywołaniach z pominięciem aplikacji. Czysta usługa decyduje, co oferują strony planisty. Kolejność faz: baza z dowodem w smoke, logika i trasy, strony planisty, na końcu widok pracownika, dokumentacja i wdrożenie.

| Zagadnienie | Zasada |
| --- | --- |
| Linia wersji | wspólne `series_id` i `version` 1, 2, 3…; niezależne grafiki mają różne serie, także na te same dni |
| Obowiązująca | zatwierdzona wersja o najwyższym numerze w serii |
| Zastąpiona | zatwierdzona, gdy w serii jest zatwierdzona o wyższym numerze |
| Nową wersję tworzy się | tylko z obowiązującej i tylko, gdy seria nie ma szkicu |
| Kopiowane | data początkowa, etykieta, obsada, skład, przypisania razem z `source` (wygenerowane zostają wygenerowane); bez wskazań i rekordu zatwierdzenia |
| Data wersji 2+ | stała |
| Odrzucić można | tylko szkic o numerze 2+; następny szkic dostaje ten sam numer |
| Pracownik w składzie obowiązującej | jej tydzień; przy numerze 2+ napis o zmianie |
| Pracownik był w zatwierdzonej wersji, nie ma go w obowiązującej | karta bez zmian z informacją; nie dostaje dopisku o wspólnych dniach i nie wywołuje go |
| Pracownik tylko w składzie szkicu | niczego nie widzi |

Przyjęty kompromis (decyzja autora): ponieważ kopia zachowuje `source`, „Usuń wygenerowane” w szkicu wersji zdejmuje także wpisy, które były już raz zatwierdzone. Stara wersja pozostaje nietknięta.

## Critical Implementation Details

- **Wyścig przy tworzeniu**: `create_schedule_version` najpierw blokuje wszystkie wiersze serii (w kolejności `id`), a status i istnienie szkicu czyta dopiero w osobnych instrukcjach po blokadzie. Inaczej zatwierdzenie kończące się między dwoma odczytami pozwoliłoby skopiować wersję, która przestała być obowiązująca.
- **Wyścig przy odrzuceniu**: `discard_schedule_version` blokuje wiersz przed pierwszą kontrolą. Bez tego `delete` czekający na trwające zatwierdzanie usunąłby po jego commicie już zatwierdzoną wersję, bo funkcja omija RLS. Obsada jest usuwana jawnie jako pierwsza, bo `approve_schedule` blokuje tabele w tej kolejności.
- **Izolacja**: RLS nie chroni wnętrza funkcji `security definer`. Obie nowe funkcje zaczynają od `is_planner()`, a `my_schedule` ma nadal sam sobie nakładać warunek roli, `auth.uid()` i statusu.
- **Smoke a nowy panel**: asercje obsadzania wymagają dokładnie jednego `h1`, okresu i etykiety jako osobnych akapitów (`scripts/smoke.mjs:2300-2310`) i jednej tabeli przed pokryciem (`:2517-2524`), czytają przyciski z `aria-pressed`, a baner porównują jako cały akapit. Panel wersji nie może dodać tabeli ani `h1` i nie zmienia tych akapitów.
- **Lokalne środowisko**: przed pracą na bazie sprawdź, że `.env` i `.dev.vars` w tym worktree wskazują lokalny stack, nie projekt w chmurze. Migracje stosuj przez `npx supabase migration up --local`; lokalna baza ma dane testowe autora, więc bez `db reset` bez zgody.

## Phase 1: Baza: wersje i widoczność

### Overview

Migracja z linią wersji, dwiema funkcjami i nową widocznością, z dowodem przez PostgREST i RPC. Kod aplikacji się nie zmienia (nowe kolumny ignoruje).

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261129120000_schedule_versions.sql` (nowy)

**Intent**: Dać grafikom linię wersji, której niezmienniki trzyma baza, i sprawić, że pracownik dostaje tylko obowiązującą wersję.

**Contract**:

- `schedules.series_id uuid not null default gen_random_uuid()` i `version integer not null default 1` (CHECK `version >= 1`), unikalność `(series_id, version)` i częściowy indeks unikalny na `series_id` dla `status = 'draft'`. Istniejące wiersze dostają każdy własną serię. Bez nowych grantów na kolumnach, więc sesja ich nie wstawia ani nie zmienia.
- Trigger przed zmianą `start_date`: przy `old.version > 1` i innej dacie błąd `PT422`.
- `create_schedule_version`: `security definer`, `set search_path = ''`, `execute` tylko dla `authenticated`. Błędy w tej kolejności: `42501` nie planista; `PT404` brak grafiku; `PT412` źródło nie jest obowiązującą wersją (także szkic); `PT409` seria ma szkic, `detail` to jego `id`. Kopiuje w jednej transakcji wiersz grafiku (ta sama seria, numer o 1 większy), obsadę, skład i przypisania z `source`. Zwraca `id` szkicu.
- `discard_schedule_version`: te same zasady dostępu. Po kontroli roli pierwszym odczytem jest `select ... for update` na wierszu grafiku, a status i numer sprawdza się z tego odczytu. Błędy: `42501`; `PT404`; `PT423` zatwierdzony; `PT422` wersja 1. Usuwa jawnie obsadę, potem skład, potem wiersz grafiku (kolejność jak w `save_schedule`); przypisania znikają kaskadą.
- `my_schedule`: typ wyniku się zmienia, więc `drop` i `create`, a potem ponownie `revoke` i `grant`. Dla każdej serii, w której wywołujący był w składzie którejkolwiek zatwierdzonej wersji z `start_date >= p_since`, wynik pochodzi z obowiązującej wersji. Gdy nie ma go w jej składzie: dokładnie jeden wiersz z `null` w dniu, nazwie i godzinach i `on_roster = false`. `changed` to `version >= 2`. Warunki roli i konta jak dotąd.
- `schedule_summaries`: `create or replace` z ponownie podanym `security_invoker = true`, na końcu kolumny `version` i `superseded`.

```sql
public.create_schedule_version(p_schedule_id uuid) returns uuid
public.discard_schedule_version(p_schedule_id uuid) returns void
public.my_schedule(p_since date) returns table (
  schedule_id uuid, start_date date, approved_at timestamptz,
  day_offset smallint, shift_name text, start_minute smallint, end_minute smallint,
  changed boolean, on_roster boolean
)
```

#### 2. Smoke bazy

**File**: `scripts/smoke.mjs`

**Intent**: Utrzymać istniejące asercje i udowodnić reguły wersji na prawdziwych kontach.

**Contract**:

- `SUMMARY_COLUMNS` i `isScheduleSummary` z `version` (1) i `superseded` (false); `MY_SCHEDULE_COLUMNS` i oczekiwane wiersze z `changed` (false) i `on_roster` (true).
- Nowa lista kroków po `...mySchedulePageSteps`, przed sprzątaniem, na fiksturze z tabeli niżej: etykiety `Smoke-<runId>-ver-<klucz>`, własne zmiany `Smoke-<runId>-ver-*`, daty liczone od dnia uruchomienia, wiersze `own` i `other` jak w fiksturze „my” (`:6547-6700`), z własnym builderem argumentów `approve_schedule`. Tygodnie nie przecinają się z fiksturą „my” (od dziś − 28 do dziś + 34).

| Grafik | Początek | Stan po krokach bazy | Do czego |
| --- | --- | --- | --- |
| R | dziś + 42 | wersja 1 zatwierdzona z `own` i `other` (jeden wpis `generated`, jedna zmiana tylko w tej wersji), wersja 2 zatwierdzona bez `own` | karta „usunięty”, „Zastąpiony”, obowiązująca 2+ bez szkicu |
| X | dziś + 42 | niezależny zatwierdzony z `own` | widoczny obok R; ani karta R, ani karta X nie ma dopisku o wspólnych dniach |
| C | dziś + 56 | wersje 1 i 2 zatwierdzone z `own`, własna zmiana słownika | karta „zmieniony”; na nim kroki tras i stron tworzą i odrzucają szkice |
| D | dziś + 70 | oryginalny szkic | odmowy utworzenia i odrzucenia |

- Kopia (na R): wiersze obsady, składu i przypisań szkicu przed zmianami, w tym `source = 'generated'`, równe źródłu; pracownik przy istniejącym szkicu widzi nadal wersję 1.
- Odmowy: utworzenie przez pracownika i konto bez roli 403, anonim odrzucony; ze szkicu D 412; drugi raz 409 z `id` szkicu; zapis `series_id` lub `version` przez PostgREST 42501; `save_schedule` z inną datą w wersji 422 bez zmian w danych; odrzucenie D 422, zatwierdzonego 423, przez pracownika 403; odrzucenie szkicu wersji 204 i brak jego wierszy.
- Widoczność: dla R jeden wiersz z `on_roster = false` i żadnego z wersji 1; dla C wiersze wersji 2 z `changed = true`; X widoczny; widok listy oznacza starsze jako `superseded`.
- Kroki tras i stron zostawiają fiksturę w stanie z tabeli (szkice na C są odrzucane). Po `mySchedulePageSteps` planista i pracownik są wylogowani, a z limitu `sign_in_sign_ups` (30 na 5 minut, `supabase/config.toml:205`) zostaje ok. 10 logowań, więc cały blok używa po jednej lub dwóch sesji na rolę; PostgREST i RPC korzystają z zapamiętanego `accessToken`.
- Sprzątanie: kontrola tabel zatwierdzenia obejmuje identyfikatory zatwierdzonych grafików fikstury (`:9816-9824`).

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local`
- `npm run smoke` przechodzi z nowymi krokami bazy (wersje, `my_schedule`, widok listy)
- `npm test` i `npm run lint` przechodzą

#### Manual Verification:

- Przegląd SQL: kontrola roli jako pierwsza instrukcja obu funkcji, granty `execute`, `my_schedule` nie oddaje cudzych danych
- Dwa równoległe wywołania `create_schedule_version` (dwa połączenia): drugie czeka i dostaje `PT409`
- Lista grafików na lokalnych danych autora wygląda po migracji jak przed nią
- Zatwierdzanie i odrzucanie tego samego szkicu na dwóch połączeniach: odrzucenie czeka i dostaje `PT423`

**Implementation Note**: po fazie zatrzymaj się na potwierdzenie.

---

## Phase 2: Logika i trasy planisty

### Overview

Typy, czyste reguły wersji, funkcje danych i dwie operacje API: utworzenie i odrzucenie wersji.

### Changes Required:

#### 1. Typy

**File**: `src/types.ts`

**Intent**: Przenieść linię wersji do kontraktów aplikacji.

**Contract**: nowy `ScheduleVersion { id; version; status }`; `Schedule` dostaje `seriesId` i `version`, `ScheduleSummary` dostaje `version` i `superseded`. Fikstury testów uzupełnione.

#### 2. Reguły wersji

**File**: `src/lib/services/schedule-version.ts` i `schedule-version.test.ts` (nowe)

**Intent**: W jednym czystym miejscu rozstrzygać, co o serii pokazać i co na niej wolno.

**Contract**:

- `describeVersions(versions, id)` zwraca obowiązującą wersję, szkic, wersję zastępującą oglądaną, poprzednią zatwierdzoną (o najwyższym numerze niższym niż oglądana) oraz `canCreate` (oglądana obowiązuje i nie ma szkicu) i `canDiscard` (oglądana to szkic 2+). Wynik niezależny od kolejności wejścia (`expectDeterministic`).
- `changedShifts(snapshot, current, usedShiftIds)`: zmiany obecne i w migawce obowiązującej wersji, i w szkicu, które mają dziś inną nazwę lub godziny, jako pary „było, jest” w stałej kolejności. Zmiana dodana do szkicu lub z niego usunięta się nie liczy. Testy: inna nazwa, inne godziny, brak różnic, zmiana tylko po jednej stronie.
- `classifyVersionFailure(code, details)`: `PT404` brak, `PT409` z UUID w `details` szkic istnieje, `PT412` dane nieaktualne, reszta błąd.
- `classifyDiscardFailure(code)`: `PT404`, `PT423` zatwierdzony, `PT422` to nie wersja, reszta błąd.
- Polskie komunikaty odmów w jednym obiekcie dla tras i hooka.
- Testy: sama wersja 1 zatwierdzona; zatwierdzona i szkic; dwie zatwierdzone; oryginalny szkic bez `canDiscard`; `PT409` bez poprawnego `id` to błąd.

#### 3. Odmowa zmiany daty

**File**: `src/lib/services/schedule.ts`, `schedule.test.ts`

**Intent**: Nazwać odmowę z triggera, żeby nie kończyła się jako 500.

**Contract**: `classifySaveFailure` mapuje `PT422` na `period_locked`; komunikat „Data początkowa wersji jest stała.” jako stała obok.

#### 4. Dane

**File**: `src/lib/schedules.ts`

**Intent**: Czytać pola wersji i wywoływać nowe funkcje w jedynym module znającym tabele grafiku.

**Contract**: `LIST_SELECT` i `DETAIL_SELECT` rozszerzone; `listScheduleVersions(supabase, seriesId)`, `createScheduleVersion(supabase, id)`, `discardScheduleVersion(supabase, id)` z typowanymi wynikami (id niebędące UUID to „brak” bez zapytania); `SaveScheduleResult` dostaje `period_locked`.

#### 5. Trasy

**File**: `src/pages/api/schedules/[id]/versions.ts` (nowy), `src/pages/api/schedules/[id].ts`

**Intent**: Udostępnić utworzenie i odrzucenie wersji planiście.

**Contract**: `prerender = false`, odpowiedzi przez `jsonResponse`, dostęp z domyślnej reguły `access.ts` (tylko planista).

- `POST /api/schedules/[id]/versions` bez treści: 201 `{ id }`; 404 `not_found`; 409 `{ error: "version_draft_exists", id }`; 409 `schedule_changed`; 503 `not_configured`; 500 `failed`.
- `DELETE /api/schedules/[id]`: 200 `{ ok: true }`; 404 `not_found`; 409 `schedule_approved`; 409 `not_a_version`; 503; 500.
- `PUT /api/schedules/[id]`: `period_locked` daje 422 `{ errors: { startDate } }`.

#### 6. Testy dostępu i smoke tras

**File**: `src/lib/services/access.test.ts`, `scripts/smoke.mjs`

**Intent**: Pokryć nową ścieżkę i odpowiedzi tras.

**Contract**: `/api/schedules/<id>/versions` w przypadkach tylko dla planisty. Smoke: anonim 401 i pracownik 403 na obu operacjach; utworzenie na C 201, powtórzenie 409 z tym samym `id`, ze szkicu D 409 `schedule_changed`, nieznane id 404; `PUT` szkicu wersji z inną datą 422, z tą samą 200; `DELETE` D i zatwierdzonego 409, szkicu wersji 200, ponownie 404 (C zostaje bez szkicu). `POST` i `DELETE` bez treści idą przez wspólny helper `request`, który wysyła `Origin` (`scripts/smoke.mjs:104-118`).

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym `schedule-version`, `classifySaveFailure` i `access`
- `npm run lint` i `npx astro check` przechodzą
- `npm run smoke` przechodzi z krokami nowych tras

---

## Phase 3: Strony planisty

### Overview

Planista tworzy, odrzuca i rozpoznaje wersje na liście, obsadzaniu i edycji.

### Changes Required:

#### 1. Lista grafików

**File**: `src/pages/schedules/index.astro`

**Intent**: Pokazać wszystkie wersje tak, żeby dało się je odróżnić.

**Contract**: kolumna „Wersja” po „Etykieta” (w kartach wiersz „Wersja: N”); status „Zastąpiony” przed „Zatwierdzony …” i „Szkic”; dla numeru 2+ etykiety dostępności linków kończą się „, wersja N”. Akcje i kolejność bez zmian.

#### 2. Panel akcji wersji

**File**: `src/components/schedules/VersionActions.tsx`, `src/components/hooks/useScheduleVersion.ts` (nowe)

**Intent**: Jedna mała wyspa na „Utwórz nową wersję” i „Odrzuć szkic wersji”.

**Contract**:

- Utworzenie bez potwierdzenia; 201 i 409 `version_draft_exists` prowadzą tak samo na `/schedules/<id>/assign` szkicu (bezpieczne po podwójnym kliknięciu i zgubionej odpowiedzi); 409 `schedule_changed` pokazuje komunikat i „Odśwież stronę”; 401/403 komunikat o sesji.
- Odrzucenie po dwustopniowym potwierdzeniu jak w `DeleteAbsenceButton` (fokus na bezpiecznym przycisku, pytanie podaje numer i mówi, że obowiązująca wersja zostaje); 200 i 404 prowadzą na `/schedules` przez `replace`; 409 komunikat i odświeżenie.

#### 3. Strona obsadzania

**File**: `src/pages/schedules/[id]/assign.astro`

**Intent**: Powiedzieć, którą wersję planista ogląda, co widzą pracownicy i co może zrobić.

**Contract**: wersje serii czytane razem z resztą danych; „Wersja N” jako osobny akapit pod okresem i etykietą, gdy seria ma więcej niż jedną. Akapit banera bez zmian, panel pod nim i niezależnie od tego, czy jest co obsadzać; teksty jako całe napisy w jednej linii.

| Oglądany | Tekst | Akcja |
| --- | --- | --- |
| zastąpiony | „Zastąpiony przez wersję M. Pracownicy widzą tamtą wersję.” | link „Zobacz wersję M” |
| obowiązujący, jest szkic | „Trwa poprawka: szkic wersji M. Pracownicy widzą tę wersję do czasu jego zatwierdzenia.” | link „Przejdź do szkicu wersji M” |
| obowiązujący, bez szkicu | „Powstanie szkic z kopią tego grafiku. Pracownicy widzą tę wersję, dopóki nie zatwierdzisz nowej.” | „Utwórz nową wersję” |
| szkic 2+ | „Szkic wersji N. Pracownicy widzą wersję M do czasu zatwierdzenia.” i „Wskazania liczą się na bieżących zmianach, etatach i nieobecnościach, więc mogą się różnić od zatwierdzonej wersji.” | link „Zobacz wersję M”, „Odrzuć szkic wersji” |

- Obowiązująca wersja 2+, ze szkicem i bez, ma też link „Zobacz wersję M” do poprzedniej zatwierdzonej.
- Szkic 2+ wymienia zmiany słownika (`changedShifts` na migawce obowiązującej wersji z `getApproval`): zdanie „Od wersji M zmieniły się zmiany ze słownika. Po zatwierdzeniu pracownicy zobaczą nowe nazwy i godziny:” i lista pozycji w postaci „Rano 06:00–14:00 → Rano 07:00–15:00”. Bez różnic nie ma ani zdania, ani listy.

#### 4. Strona edycji i formularz

**File**: `src/pages/schedules/[id].astro`, `src/components/schedules/ScheduleForm.tsx`

**Intent**: Zablokować datę w wersji i wskazać drogę do zmiany zatwierdzonego grafiku.

**Contract**: zatwierdzony dostaje w osobnym akapicie zdanie „Zmiany wprowadza się przez nową wersję, tworzoną na stronie zatwierdzonego grafiku.” (dotychczasowy akapit bez zmian, nadal zero pól). Szkic 2+: „Wersja N” przy nagłówku, pole daty `readOnly` z podpowiedzią „Data początkowa wersji jest stała: wersja dotyczy tych samych dni co poprzednia.”, bez ostrzeżenia o przesunięciu przypisań.

#### 5. Potwierdzenie zatwierdzenia

**File**: `src/components/schedules/ApprovalSection.tsx`, `AssignmentGrid.tsx`

**Intent**: Przed ostatecznym krokiem powiedzieć, że zatwierdzenie zmieni widok pracowników.

**Contract**: dla `schedule.version >= 2` dodatkowy akapit poza `role="alert"`: „To nowa wersja: po zatwierdzeniu zastąpi poprzednią w widoku pracowników, a osoby usunięte ze składu zobaczą, że ich nie obejmuje.”

#### 6. Smoke stron

**File**: `scripts/smoke.mjs`

**Intent**: Dopasować asercje listy i sprawdzić strony serii.

**Contract**: `listsApiSchedule`, `listsApprovedSchedule` i pozostałe odczyty komórek po indeksie z ośmioma komórkami. Nowe kroki na fiksturze wersji: wiersze listy (numer, „Zastąpiony”, „Podgląd”, etykieta dostępności), cztery stany panelu z tabeli wyżej (i brak przycisku tworzenia poza stanem „bez szkicu”), link do poprzedniej wersji na obowiązującej 2+, pole daty tylko do odczytu w edycji szkicu wersji. Na szkicu C najpierw brak zdania o zmianach słownika, a po zmianie godzin zmiany C dokładna pozycja listy; potem szkic jest odrzucany. Ograniczenia istniejących asercji jak w „Critical Implementation Details” i `:5884-5888` dla zablokowanej strony edycji.

### Success Criteria:

#### Automated Verification:

- `npm test`, `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z zaktualizowaną listą i krokami stron wersji

#### Manual Verification:

- Pełny przepływ w przeglądarce: nowa wersja z zatwierdzonego grafiku, poprawka, zatwierdzenie, status „Zastąpiony” na liście
- Odrzucenie szkicu wersji z potwierdzeniem; fokus na bezpiecznym przycisku
- Szybkie dwukrotne kliknięcie „Utwórz nową wersję” kończy się jednym szkicem
- Nieobecność dodana po zatwierdzeniu blokuje zatwierdzenie nowej wersji, a stara zostaje obowiązująca
- Lista i panel wersji są czytelne na wąskim ekranie

**Implementation Note**: po fazie zatrzymaj się na potwierdzenie.

---

## Phase 4: Widok pracownika, dokumentacja i wdrożenie

### Overview

„Mój grafik” mówi o zmianie i o usunięciu ze składu, dokumenty opisują wersje, a autor wdraża.

### Changes Required:

#### 1. Odczyt i logika widoku

**File**: `src/types.ts`, `src/lib/my-schedule.ts`, `src/lib/services/my-schedule.ts` i testy

**Intent**: Przenieść dwie flagi funkcji do tygodni i nie ostrzegać o nakładaniu z powodu tygodnia bez udziału pracownika.

**Contract**: `MyScheduleRow` dostaje `changed` i `onRoster`, `MyScheduleWeek` dostaje `changed` i `removed`. `overlaps` liczone tylko wśród tygodni nieusuniętych; tydzień usunięty ma `overlaps = false`. Testy: karta usunięta; nie oznacza innej jako nakładającej; napis o zmianie; wynik niezależny od kolejności wierszy.

#### 2. Strona „Mój grafik”

**File**: `src/pages/my-schedule.astro`

**Intent**: Pracownik widzi, że grafik się zmienił, także gdy go już nie obejmuje.

**Contract**: tydzień zmieniony ma pod czasem zatwierdzenia „Grafik zmieniony: to nowa wersja tego tygodnia.”. Tydzień usunięty to karta z okresem, czasem zatwierdzenia i „Grafik na te dni został zmieniony i nowa wersja Cię nie obejmuje.”, bez listy dni i sumy; atrybut `data-schedule-start` zostaje. Komentarz przy `OVERLAP_NOTE` mówi, że dotyczy niezależnych grafików.

#### 3. Smoke widoku pracownika

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić obie karty w HTML na koncie pracownika.

**Contract**: kroki na fiksturze wersji, po istniejących asercjach „Mój grafik” (które nie mogą zobaczyć nowych grafików): dokładne teksty karty usuniętej (R) i zmienionej (C); R i X mają tę samą datę początkową, więc karty rozróżnia się po treści i żadna nie ma dopisku o wspólnych dniach; nazwa zmiany występującej tylko w wersji 1 grafiku R nie pojawia się w HTML.

#### 4. Dokumentacja

**File**: `CLAUDE.md`, `README.md`, `context/deployment/deploy-plan.md`

**Intent**: Opisać wersje i poprawić zdania, które przestają być prawdą.

**Contract**: w `CLAUDE.md` akapit o wersjach (kolumny, dwie funkcje i ich błędy, trasy, widoczność, zakres smoke) oraz korekty: „nikt nie usuwa grafiku przez aplikację” (poza szkicem wersji), pięć funkcji `security definer`, kolumny `my_schedule`, nakładające się grafiki „do czasu S-12”. W `README.md` fragmenty o grafikach i widoku pracownika. W `deploy-plan.md` sekcja S-12: `npx supabase db push` przed `npx wrangler deploy`, kroki sprawdzenia, miejsce na wynik i wycofanie.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym przypadki karty bez zmian i dopisku o wspólnych dniach
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami „Mój grafik” dla wersji

#### Manual Verification:

- Na telefonie: po zatwierdzeniu nowej wersji pracownik widzi tylko ją, z napisem o zmianie
- Pracownik usunięty z nowej wersji widzi kartę „nie obejmuje Cię”; szkic wersji niczego mu nie zmienia
- Przed wdrożeniem domknięte kroki produkcyjne S-11 (przegląd zatwierdzonych grafików)
- Po `db push` i wdrożeniu przepływ działa na produkcji, a w `wrangler tail` nie ma `exceededCpu`

**Implementation Note**: kroki na produkcji wykonuje autor; agent niczego tam nie czyta ani nie zmienia i nie uruchamia smoke.

---

## Testing Strategy

### Unit Tests:

- `describeVersions`, `changedShifts` i klasyfikacja błędów obu funkcji.
- `classifySaveFailure` z `PT422`.
- `buildMyWeeks`: karta usunięta, flaga zmiany, nakładanie tylko między tygodniami z udziałem pracownika.
- Mapowanie dwóch nowych kolumn w `src/lib/my-schedule.ts`; nowa ścieżka w `access`.

### Integration Tests:

- Smoke: niezmienniki bazy i odmowy, trasy, strony planisty i „Mój grafik” na fiksturze serii.

### Manual Testing Steps:

1. Zatwierdź grafik, utwórz wersję, zdejmij jedną osobę ze składu, drugiej zmień dzień, zatwierdź.
2. Zaloguj się jako obie osoby na telefonie i porównaj z oczekiwanymi kartami.
3. Utwórz wersję 3, sprawdź, że pracownik nic nie widzi, i odrzuć ją.

## Performance Considerations

- Worker ma już p99 czasu CPU powyżej limitu 10 ms (`context/deployment/deploy-plan.md:204-209`). Wycinek dodaje na stronie obsadzania odczyt wersji serii, a w szkicu wersji także odczyt migawki obowiązującej wersji (I/O), jedną małą wyspę i porównanie kilku zmian słownika, bez nowych obliczeń reguł.
- `my_schedule` korzysta z istniejącego indeksu `schedule_employees (employee_id)` i nowej unikalności `(series_id, version)`; to samo dotyczy `superseded` w widoku listy.
- Każda wersja to osobny wiersz listy, więc limit 100 wypełnia się szybciej.

## Migration Notes

- Istniejące grafiki stają się seriami o numerze 1; nic widocznego się nie zmienia.
- Kolejność wdrożenia: `db push`, potem kod. Obecny kod działa na nowym schemacie (czyta jawnie wybrane kolumny).
- `npx wrangler rollback` cofa kod, nie schemat. Po cofnięciu pracownicy nadal dostają tylko obowiązujące wersje (rozstrzyga SQL), osoba usunięta widzi tydzień z samymi „brak zmiany”, a zmiana daty w szkicu wersji kończy się 500.
- `db push` zastosuje wszystkie brakujące migracje, także S-11, jeśli nie ma jej jeszcze na produkcji; dlatego najpierw przegląd zatwierdzonych grafików z `deploy-plan.md`, sekcja S-11.

## Aneks po przeglądzie implementacji (2026-11-30)

Zmiany spoza „Changes Required”, przyjęte (`reviews/impl-review.md`):

- Tabela listy grafików przewija się w poziomie, żeby ósma kolumna nie ucięła akcji.
- `deploy-plan.md`, sekcja S-12, ma SQL usuwający całą testową serię na produkcji (nieodwracalne, z podglądem przed nim).
- Utworzenie wersji z nieznanego grafiku (404) ma w panelu własny komunikat.
- Po przeglądzie: odpowiedź `my_schedule` bez `changed` i `on_roster` czytana jest jak przed wersjami (kod wdrożony przed migracją nie mówi nikomu, że go zdjęto); szkic wersji 1 nie czyta serii, a szkic wersji czyta z migawki tylko zmiany.

## References

- Wymaganie: `context/foundation/prd.md:102` (FR-021); roadmapa: `context/foundation/roadmap.md:259-269`
- Wzorzec funkcji i blokad: `supabase/migrations/20261127084657_schedule_approval.sql:237-498`
- Widoczność pracownika: `supabase/migrations/20261128120000_my_schedule.sql`
- Potwierdzenie usunięcia: `src/components/absences/DeleteAbsenceButton.tsx`, `src/components/hooks/useDeleteAbsence.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza: wersje i widoczność

#### Automated

- [x] 1.1 Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local` — 261c700
- [x] 1.2 `npm run smoke` przechodzi z nowymi krokami bazy (wersje, `my_schedule`, widok listy) — 261c700
- [x] 1.3 `npm test` i `npm run lint` przechodzą — 261c700

#### Manual

- [x] 1.4 Przegląd SQL: kontrola roli jako pierwsza instrukcja obu funkcji, granty `execute`, `my_schedule` nie oddaje cudzych danych — 261c700
- [x] 1.5 Dwa równoległe wywołania `create_schedule_version` (dwa połączenia): drugie czeka i dostaje `PT409` — 261c700
- [x] 1.6 Lista grafików na lokalnych danych autora wygląda po migracji jak przed nią — 261c700
- [x] 1.7 Zatwierdzanie i odrzucanie tego samego szkicu na dwóch połączeniach: odrzucenie czeka i dostaje `PT423` — 261c700

### Phase 2: Logika i trasy planisty

#### Automated

- [x] 2.1 `npm test` przechodzi, w tym `schedule-version`, `classifySaveFailure` i `access` — 5e64138
- [x] 2.2 `npm run lint` i `npx astro check` przechodzą — 5e64138
- [x] 2.3 `npm run smoke` przechodzi z krokami nowych tras — 5e64138

### Phase 3: Strony planisty

#### Automated

- [x] 3.1 `npm test`, `npm run lint` i `npx astro check` przechodzą — 137a99c
- [x] 3.2 `npm run build` przechodzi — 137a99c
- [x] 3.3 `npm run smoke` przechodzi z zaktualizowaną listą i krokami stron wersji — 137a99c

#### Manual

- [x] 3.4 Pełny przepływ w przeglądarce: nowa wersja z zatwierdzonego grafiku, poprawka, zatwierdzenie, status „Zastąpiony” na liście — 137a99c
- [x] 3.5 Odrzucenie szkicu wersji z potwierdzeniem; fokus na bezpiecznym przycisku — 137a99c
- [x] 3.6 Szybkie dwukrotne kliknięcie „Utwórz nową wersję” kończy się jednym szkicem — 137a99c
- [x] 3.7 Nieobecność dodana po zatwierdzeniu blokuje zatwierdzenie nowej wersji, a stara zostaje obowiązująca — 137a99c
- [x] 3.8 Lista i panel wersji są czytelne na wąskim ekranie — 137a99c

### Phase 4: Widok pracownika, dokumentacja i wdrożenie

#### Automated

- [x] 4.1 `npm test` przechodzi, w tym przypadki karty bez zmian i dopisku o wspólnych dniach — ee3b417
- [x] 4.2 `npm run lint` i `npx astro check` przechodzą — ee3b417
- [x] 4.3 `npm run build` przechodzi — ee3b417
- [x] 4.4 `npm run smoke` przechodzi z krokami „Mój grafik” dla wersji — ee3b417

#### Manual

- [x] 4.5 Na telefonie: po zatwierdzeniu nowej wersji pracownik widzi tylko ją, z napisem o zmianie — ee3b417
- [x] 4.6 Pracownik usunięty z nowej wersji widzi kartę „nie obejmuje Cię”; szkic wersji niczego mu nie zmienia — ee3b417
- [x] 4.7 Przed wdrożeniem domknięte kroki produkcyjne S-11 (przegląd zatwierdzonych grafików) — ae50fcc
- [x] 4.8 Po `db push` i wdrożeniu przepływ działa na produkcji, a w `wrangler tail` nie ma `exceededCpu` — ae50fcc
