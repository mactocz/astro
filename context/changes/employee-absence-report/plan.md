# Employee absence report Implementation Plan

## Overview

Wycinek S-13 z roadmapy (FR-004, FR-005, FR-014): pracownik z kontem sam zgłasza nieobecność inną niż urlop (zwolnienie lekarskie L4 albo inną), bez akceptacji planisty, i widzi wszystkie swoje nieobecności. Planista widzi, które wpisy zgłosił pracownik i które z nieobecności kolidują ze zmianą w zatwierdzonym grafiku.

To pierwszy zapis do bazy tokenem pracownika, więc szczelność w samej bazie (RLS i wyzwalacze) jest ważniejsza niż wygoda w aplikacji.

## Current State Analysis

- Tabela `absences` (`supabase/migrations/20261126204500_absences.sql:19-33`) ma `employee_id`, `type`, `status` (domyślnie `approved`), dwie daty i `created_at`. Nie ma informacji, kto wpisał.
- RLS ma cztery polityki, wszystkie dla planisty (`:43-50`). Granty `select`, `delete`, `insert (employee_id, type, start_date, end_date)` i `update (type, start_date, end_date)` ma rola `authenticated`, wspólna dla planisty i pracownika (`:53-62`). Pracownika zatrzymują wyłącznie polityki.
- Pracownik czyta dziś tylko własny wiersz `employees` (polityka `employee can select own employee row`).
- Silnik reguł traktuje `approved` jak nieobecność krytyczną i obniżającą normę (`src/lib/services/absence.ts:63-84`). Nic nie wykrywa nakładających się nieobecności i nic nie ogranicza ich liczby.
- Odczyt zasilający reguły rzuca błąd przy 1000 wierszy (`src/lib/absences.ts:81-86`), więc nieograniczone wpisy jednego konta mogłyby wyłączyć planiście kontrolę grafiku.
- `src/lib/services/access.ts:11-44` dopasowuje ścieżki dokładnie i nie ma poziomu tylko dla pracownika.
- `AbsenceForm` i `useAbsenceForm` są związane z planistą (wybór osoby, urlop, `/api/absences`).
- Zatwierdzony grafik nie czyta nieobecności; wpis dodany po zatwierdzeniu nigdzie przy nim nie widnieje.
- Smoke zakłada, że pracownik nie widzi i nie zapisuje nieobecności (`scripts/smoke.mjs:1598-1649` oraz pusta lista z `absences` w krokach S-11, `:6819-6833`), że wiersz ma siedem kolumn (`:1494`) i że „Mój grafik” ma dokładnie jeden link i żadnej wyspy React.

## Desired End State

- Pracownik na telefonie otwiera z „Mój grafik” stronę „Moje nieobecności”, zgłasza L4 albo inną nieobecność zaczynającą się dziś lub później i od razu widzi ją na liście obok wpisów planisty.
- Gdy dni nakładają się na jego istniejącą nieobecność, dostaje ostrzeżenie z tymi wpisami i może potwierdzić albo wrócić do edycji.
- Może usunąć własne zgłoszenie, które zaczyna się dziś lub później. Wpisu planisty ani wpisu poprawionego przez planistę nie usunie.
- Zgłoszenie od razu liczy się w regułach jak wpis planisty (krytyczna kolizja, obniżona norma).
- Planista widzi przy takim wpisie „Zgłoszona przez pracownika”, a przy każdej zatwierdzonej nieobecności kolidującej ze zmianą w zatwierdzonym grafiku link do tego grafiku.
- Wszystkie ograniczenia pracownika trzymają także przy wywołaniach PostgREST z pominięciem aplikacji.

Weryfikacja: `npm test`, `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke` na lokalnym stacku oraz przejście obu ról w przeglądarce.

### Key Discoveries:

- Wzorzec polityk „tylko własne wiersze” jest w `supabase/migrations/20261020131134_role_helpers.sql:51-57`, a komentarz migracji nieobecności (`20261126204500_absences.sql:41-42`) przewiduje, że S-13 doda je tutaj. `absences` nie ma `user_id`, więc własność idzie przez `employees.user_id`.
- Porównania zbiorów w zatwierdzaniu i generatorze nazywają pola nieobecności jawnie (`src/lib/services/approval.ts:92-125`), więc nowa kolumna ich nie dotyka; wpis dodany między otwarciem strony a zatwierdzeniem nadal daje 409 `schedule_changed`.
- `approve_schedule` blokuje `absences` przed zapisami, więc zgłoszenie pracownika w tym momencie chwilę poczeka.
- Wzorzec „409, pokaż, potwierdź” istnieje w `src/pages/api/schedules/[id].ts:9-14,50-52` i `src/components/hooks/useScheduleForm.ts:224-251`; dwustopniowe usuwanie w `src/components/absences/DeleteAbsenceButton.tsx`.
- „Dziś” w Polsce liczy `warsawDate` (`src/lib/services/my-schedule.ts:43-47`); ten sam serwis ustala, że tydzień z nocną zmianą w ostatnim dniu trwa o dzień dłużej (`:112-116`).
- Do kolizji z zatwierdzonym grafikiem są gotowe: `shiftInterval` (`src/lib/services/work-hours.ts:41-47`), `absenceInterval` i `rangesOverlap` (`src/lib/services/absence.ts:176-193`) oraz odczyty w modułach-właścicielach: `listSchedules` ze `status` i `superseded` (`src/lib/schedules.ts:132-150`), `listAssignments` (`src/lib/assignments.ts:86`) i `getApprovalShifts` z godzinami z zatwierdzenia (`src/lib/approvals.ts:88`).

## What We're NOT Doing

- Wniosków urlopowych i ich akceptacji (S-14, S-15). Pracownik nie zgłasza urlopu, a status `requested` nie jest nigdzie zapisywany.
- Edycji zgłoszenia przez pracownika (tylko usunięcie i nowy wpis).
- Powiadomień planisty (e-mail, licznik na panelu).
- Stałej uwagi w formularzu pracownika o zatwierdzonych grafikach (wybrane zostało wskazanie po stronie planisty).
- Limitu daty końca ani maksymalnej długości nieobecności (jak u planisty, do 2099).
- Blokowania nakładających się wpisów (ani w bazie, ani w aplikacji) i ostrzeżenia o nakładaniu dla planisty.
- Śladu po usuniętych zgłoszeniach.
- Oznaczeń nieobecności na „Mój grafik”.
- Wskazania kolizji dla grafików zakończonych, zastąpionych i szkiców, dla nieobecności `requested`/`rejected` ani na stronie edycji nieobecności; żadnego automatycznego tworzenia nowej wersji.
- Zmian w silniku reguł, `AbsenceOption`, podstawie zatwierdzenia i generatorze.
- Testów komponentów React.

## Implementation Approach

Od środka na zewnątrz. Najpierw baza: kolumna `reported_by`, polityki pracownika i dwa wyzwalacze, z dowodem izolacji na tokenach wszystkich czterech aktorów. Potem ścieżka pracownika (czyste reguły, trasa, strona). Następnie dwa dodatki po stronie planisty: źródło wpisu i kolizja z zatwierdzonym grafikiem. Na końcu dokumentacja i wdrożenie.

Polityki RLS, a nie funkcja `security definer`: to jedna tabela bez pól ukrywanych przed właścicielem, wzorzec z S-07 przewiduje polityki, a funkcja `definer` omijałaby RLS i trzymałaby całą ochronę w swojej treści.

Faza 4 stoi osobno i można ją pominąć, jeśli zabraknie czasu (twardy termin 2026-12-06, po tym wycinku zostają S-14 i S-15): fazy 1–3 i 5 dają kompletne S-13.

## Critical Implementation Details

- **Kolejność wyzwalaczy i RLS**: wyzwalacze `BEFORE INSERT` działają przed sprawdzeniem `with check`, więc licznik limitu uruchamia się też dla cudzego `employee_id` (widzi tam zero wierszy i przepuszcza do odmowy przez politykę). Funkcja licznika zostaje `security invoker`.
- **Domyślna wartość `reported_by`** woła `public.current_app_role()`, a z klucza service-role też się do tej tabeli wstawia (smoke). Taki insert musi nadal działać i dawać `planner`.
- **„Dziś”** to dzień w Europe/Warsaw po obu stronach: `warsawDate` w aplikacji i `(now() at time zone 'Europe/Warsaw')::date` w bazie.
- **Kolejność wdrożenia**: `npx supabase db push` przed `npx wrangler deploy`. Po Fazie 1 aplikacja czyta `reported_by`, więc bez migracji strony nieobecności i obsadzania zawiodą.
- **Środowisko lokalne**: worktree nie ma `node_modules` (`npm ci`) ani `.dev.vars`. `.dev.vars` powstaje z `npx supabase status -o env`, nigdy z wartości hostowanych z głównego checkoutu. Migrację nakłada `npx supabase migration up --local`; `db reset` tylko po zgodzie autora (w lokalnej bazie są dane testowe).
- **Smoke: kolejność i daty** (nowe wiersze pracownika zmieniają to, co widzą istniejące kroki):
  - kroki, które zapisują nieobecności jako pracownik lub na jego wierszu (Fazy 1–3), idą po `versionEmployeePageSteps`, w tej samej parze sesji (`scripts/smoke.mjs:10781-10787`); wcześniejsze fikstury zatwierdzają przez RPC z `absences: []` (wpis blisko dziś dałby `PT412`), a asercje czytają dokładne zbiory wierszy;
  - daty są dalekie (np. 2091); przypadki „dziś” i „wczoraj” od razu sprząta klucz service-role, w tym samym bloku;
  - po teście limitu jego wiersze są usuwane przed następną grupą (inaczej dalej `PT429`);
  - krok S-11 „pracownik czyta puste `absences`” (`:6819-6833`) oczekuje wyłącznie własnych wierszy;
  - `409 not_linked` (trasa i strona) da się sprawdzić tylko przed powiązaniem konta (sesja `:8034-8117`);
  - odpowiedzi 503 i 500 zostają poza smoke (nie da się ich wywołać).

## Phase 1: Baza i model

### Overview

Tabela `absences` wie, kto wpisał, a pracownik dostaje w bazie dokładnie te prawa, które ustalono, zanim jakikolwiek ekran z nich skorzysta.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261130120000_employee_absences.sql` (nowy)

**Intent**: Dodać źródło wpisu, otworzyć pracownikowi odczyt własnych nieobecności oraz wąski zapis i usuwanie, ograniczyć liczbę zgłoszeń i sprawić, że poprawka planisty przejmuje wpis.

**Contract**:

- Kolumna `reported_by text not null`, domyślnie `employee` dla sesji z rolą `employee`, w każdym innym przypadku `planner`; CHECK `absences_reported_by_valid` (`planner`, `employee`). Istniejące wiersze dostają `planner`. Żaden grant `insert`/`update` jej nie obejmuje (próba zapisu przez sesję: 42501).
- Polityki dla roli `employee` (każda z warunkiem `current_app_role() = 'employee'` i własnością przez `employee_id in (select id from public.employees where user_id = (select auth.uid()))`):
  - `select`: tylko własne wiersze;
  - `insert` (`with check`): własny wiersz, `type in ('sick_leave', 'other')`, `status = 'approved'`, `reported_by = 'employee'`, `start_date` nie wcześniej niż dziś;
  - `delete`: własny wiersz, `reported_by = 'employee'`, `start_date` nie wcześniej niż dziś;
  - brak polityki `update`.
- Wyzwalacz `BEFORE INSERT` (limit): dla sesji pracownika blokada doradcza transakcji na `employee_id`, potem odmowa z `errcode 'PT429'` i komunikatem nazywającym tabelę `absences`, gdy osoba ma już 10 wierszy z `reported_by = 'employee'` i `end_date` nie wcześniejszym niż dziś. Widzi też wiersze wstawione wcześniej tym samym poleceniem (wstawka wielu wierszy nie omija limitu).
- Wyzwalacz `BEFORE UPDATE` (przejęcie): gdy sesja planisty zmienia `type`, `start_date` lub `end_date`, `reported_by` staje się `planner`; zapis bez zmiany tych pól go nie rusza.
- Funkcje wyzwalaczy: `security invoker`, `set search_path = ''`.
- Komentarz migracji w stylu istniejących: dlaczego polityki, dlaczego limit (próg 1000 wierszy odczytu reguł), dlaczego przejęcie.

#### 2. Typy i moduł danych

**File**: `src/types.ts`, `src/lib/absences.ts`

**Intent**: Wynieść źródło wpisu do aplikacji.

**Contract**: `AbsenceReporter = "planner" | "employee"`; `Absence.reportedBy: AbsenceReporter`; `reported_by` w `COLUMNS`, `AbsenceRow` i mapowaniu. `AbsenceInput` i `AbsenceOption` bez zmian. Komentarz nagłówkowy modułu mówi, że sesja nie zapisuje `reported_by`.

#### 3. Testy jednostkowe

**File**: `src/lib/absences.test.ts`, `src/lib/services/absence.test.ts`, `src/lib/schedule-options.test.ts`

**Intent**: Dopasować mapowanie i typowane przykłady `Absence` do nowego pola; przypiąć, że `toAbsenceOptions` nadal przekazuje dokładnie pięć pól.

**Contract**: Przykłady mają `reportedBy`; klucze `AbsenceOption` bez zmian.

#### 4. Smoke bazy

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić nowe prawa pracownika i ich granice przez PostgREST, z odmowami asertowanymi po przyczynie (status, `code`, komunikat z nazwą tabeli).

**Contract**:

- Osiem kolumn wiersza (`ABSENCE_COLUMNS`) i osiem kluczy DTO (`ABSENCE_JSON_KEYS` z `reportedBy`), razem z tekstami „seven columns”.
- Kroki „pracownik czyta pustą listę” (`:1598-1649` i `:6819-6833`) zastąpione: widzi wyłącznie wiersze własnego wiersza `employees`. Konta bez roli i anonimowe bez zmian.
- Nowe kroki pracownika (kolejność i daty według „Smoke: kolejność i daty”): dodaje `sick_leave` i `other` od dziś (wiersz ma `reported_by = employee`, `status = approved`); odmowa dla `vacation`, dla daty początku wczoraj i dla cudzego `employee_id`; 42501 przy próbie zapisu `status` i `reported_by`; `update` nie zmienia żadnego wiersza; usuwa własne przyszłe zgłoszenie; nie usuwa wpisu planisty ani własnego zgłoszenia zaczętego wczoraj (wstawionego kluczem service-role).
- Limit: jedenaste zgłoszenie daje 429 / `PT429`, także we wstawce wielu wierszy.
- Przejęcie: po zmianie dat przez planistę `reported_by = planner` i pracownik nie usuwa wiersza; zapis bez zmiany zostawia `employee`.
- Wstawki kluczem service-role nadal przechodzą i dają `reported_by = planner`, gdy kolumny nie podano.
- Sprzątanie bez zmian (kaskada z `employees`).

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local`
- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z nowymi krokami bazy (lokalny stack i preview)

#### Manual Verification:

- Nieobecności sprzed migracji w lokalnej bazie mają `reported_by = planner`, a strony planisty działają jak przed zmianą

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie. Checkboxy są tylko w sekcji `## Progress`.

---

## Phase 2: Zgłaszanie przez pracownika

### Overview

Pracownik ma stronę „Moje nieobecności” z formularzem, listą i usuwaniem własnych zgłoszeń.

### Changes Required:

#### 1. Reguły zgłoszenia

**File**: `src/lib/services/own-absence.ts` (nowy), `src/lib/services/own-absence.test.ts` (nowy)

**Intent**: Jedne reguły dla formularza i trasy, jako czyste funkcje bez `astro:*`.

**Contract**:

- `OWN_ABSENCE_TYPES`: `sick_leave`, `other` z etykietami z `absence.ts`.
- `validateOwnAbsenceInput(raw, today)` → `{ type, startDate, endDate }` albo błędy pól `type`, `startDate`, `endDate`; daty w granicach 2020–2099, koniec nie przed początkiem, początek nie przed `today`. Inne klucze (`employeeId`, `status`, `reportedBy`) nie przechodzą.
- `canRemoveOwnAbsence({ reportedBy, startDate }, today)`: tylko `employee` i `startDate >= today`.
- `overlappingOwnAbsences(absences, range)`: wpisy o statusie innym niż `rejected`, które mają z zakresem choć jeden wspólny dzień, każdy rodzaj i każde źródło, w kolejności `sortAbsences`.
- Etykiety źródła dla pracownika: „Zgłoszona przez Ciebie” / „Wpisana przez planistę”.
- Testy: granice „dziś” i „wczoraj”, styk zakresów (wspólny dzień kontra dzień po dniu), pominięcie `rejected`, niezależność od kolejności wejścia (`expectDeterministic`).

#### 2. Moduł danych

**File**: `src/lib/absences.ts`, `src/lib/absences.test.ts`

**Intent**: Odczyt tylko swoich wpisów, rozróżnienie odmów bazy przy dodawaniu i usuwanie, które mówi, czy wpisu nie wolno usunąć.

**Contract**:

- `listAbsencesPage` przyjmuje opcjonalne `employeeId` (filtr obok RLS).
- `createAbsence` rozróżnia tylko `limit_reached` (`PT429`); każda inna odmowa zostaje `failed` i trafia do logu jak dotąd; trasa planisty traktuje `limit_reached` jak `failed`.
- `removeOwnAbsence(supabase, id)` → `ok`, gdy wiersz usunięto albo sesja go nie widzi (już go nie ma lub jest cudzy); `not_removable`, gdy po próbie nadal go widzi; `failed` przy błędzie.
- Nakładanie czyta się istniejącym `listAbsencesOverlapping` i filtruje po osobie.

#### 3. Trasa

**File**: `src/pages/api/my-absences/index.ts` (nowy)

**Intent**: Zgłoszenie i usunięcie przez pracownika, z osobą zawsze braną z sesji.

**Contract**:

- `export const prerender = false`; wszystkie odpowiedzi JSON z `no-store`.
- Obie metody: 403 `forbidden` dla roli innej niż `employee`, 503 `not_configured`, 409 `not_linked`, gdy konto nie ma wiersza `employees`.
- `POST` z `{ type, startDate, endDate, confirmOverlap? }`: 415/400; 422 `{ errors }`; gdy są nakładające się własne wpisy i `confirmOverlap !== true` (czytane z surowego ciała, jak `confirmRemoval`) → 409 `absence_overlaps` z `absences: [{ type, status, reportedBy, startDate, endDate }]` i nic się nie zapisuje; 429 `report_limit`; 201 `{ absence }`; 500 `failed`.
- `DELETE ?id=<uuid>`: 404 dla `id` niebędącego UUID; 409 `not_removable`; 200 `{ ok: true }` (także gdy wpisu już nie ma); 500 `failed`. Identyfikator w zapytaniu, bo tabela dostępu dopasowuje ścieżki dokładnie.

#### 4. Dostęp

**File**: `src/lib/services/access.ts`, `src/lib/services/access.test.ts`

**Intent**: Otworzyć pracownikowi dokładnie dwie nowe ścieżki.

**Contract**: `/my-absences` i `/api/my-absences` jako `any-role`; `/api/absences*` i `/absences*` zostają tylko dla planisty.

#### 5. Strona i wyspy

**File**: `src/pages/my-absences.astro`, `src/components/absences/OwnAbsenceForm.tsx`, `src/components/hooks/useOwnAbsenceForm.ts`, `src/components/absences/RemoveOwnAbsenceButton.tsx`, `src/components/hooks/useRemoveOwnAbsence.ts` (wszystkie nowe)

**Intent**: Widok na telefon: formularz na górze, pod nim własne nieobecności. Formularz planisty zostaje nietknięty.

**Contract**:

- Strona w `PlannerLayout` bez linku do panelu, `h1` „Moje nieobecności”, link „Mój grafik”, `Cache-Control: no-store`. Planista dostaje tylko komunikat, że to strona pracownika (nic się dla niego nie czyta); konto bez wiersza `employees` ten sam komunikat o braku powiązania co `/my-schedule`.
- Lista: wpisy zakończone w ostatnich 365 dniach, trwające i przyszłe (każdy rodzaj, status i źródło), karty z rodzajem, dniami z ich liczbą, statusem słownie i źródłem; przycisk „Usuń” tylko dla `canRemoveOwnAbsence`; tekst pustej listy; uwaga o obcięciu jak na liście planisty.
- Formularz: rodzaj (dwie opcje), dwie daty z `min` równym dziś; podpowiedzi: „Tutaj zgłaszasz zwolnienie lekarskie (L4) albo inną nieobecność; urlop uzgodnij z planistą.” oraz „Możesz zgłosić nieobecność zaczynającą się najwcześniej dzisiaj. Wcześniejszą wpisze planista.”
- Ostrzeżenie o nakładaniu: lista kolidujących wpisów, `role="alert"` na zdaniu, przyciski „Zgłoś mimo to” i „Wróć do edycji” (z fokusem); każda zmiana pola je czyści.
- Komunikaty dla 429 (limit 10 zgłoszeń trwających lub przyszłych), 401/403 i pozostałych błędów; po 201 `location.replace("/my-absences")`.
- Usuwanie dwustopniowe; 409 `not_removable` mówi, że wpisu nie można już usunąć i trzeba odświeżyć stronę.

#### 6. Link z „Mój grafik”

**File**: `src/pages/my-schedule.astro`

**Intent**: Jedyna droga na nową stronę z telefonu.

**Contract**: Link „Moje nieobecności” tylko dla powiązanego pracownika; strona nadal bez wyspy React.

#### 7. Smoke strony i trasy

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić trasę i stronę na istniejącej sesji pracownika (limit logowań jest bliski, nie dodawać nowych).

**Contract**: `/my-schedule` z widocznymi tygodniami ma teraz dwa linki; POST/DELETE pracownika z odpowiedziami z kontraktu poza 503 i 500 (w tym 409 z listą, potwierdzenie, 429, 409 `not_removable`, 409 `not_linked` przed powiązaniem konta, wymuszony `employeeId` w ciele ignorowany); 403 dla planisty i konta bez roli, 401 anonimowo; HTML strony: dokładne karty, przyciski tylko przy usuwalnych, komunikaty planisty i konta niepowiązanego, brak cudzych danych i adresów e-mail. Kolejność i daty według „Smoke: kolejność i daty”.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami trasy i strony pracownika

#### Manual Verification:

- Na szerokości 360 px pracownik zgłasza L4, widzi ostrzeżenie przy nakładaniu, potwierdza i usuwa własne zgłoszenie; wpis planisty nie ma przycisku usuwania
- Zgłoszenie na dzień ze zmianą w szkicu daje u planisty od razu krytyczne wskazanie i obniżoną normę

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Źródło wpisu u planisty

### Overview

Planista widzi, które wpisy zgłosił pracownik (FR-004: bez dublowania).

### Changes Required:

#### 1. Lista i edycja

**File**: `src/pages/absences/index.astro`, `src/pages/absences/[id].astro`, `src/lib/services/absence.ts`

**Intent**: Pokazać źródło tylko tam, gdzie jest inne niż zwykle, i uprzedzić o skutku poprawki.

**Contract**:

- Tylko dla `reportedBy = "employee"`: „Zgłoszona przez pracownika” jako osobny element w komórce statusu i w karcie na liście oraz osobny akapit na stronie edycji. Wpisy planisty wyglądają dokładnie jak dotąd.
- Na stronie edycji takiego wpisu zdanie: „Zmiana rodzaju lub dat sprawi, że wpis będzie traktowany jak wpisany przez planistę i pracownik go nie usunie.”
- Nadal dokładnie jeden `p[data-absence-status]`; nagłówki tabeli i pola formularza bez zmian.

#### 2. Smoke

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć oznaczenie i jego brak.

**Contract**: Lista i edycja dla zgłoszenia pracownika (tekst obecny), dla wpisu planisty (nieobecny) i po przejęciu przez poprawkę planisty (znika).

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami oznaczenia źródła

#### Manual Verification:

- Planista na liście (tabela i karty) rozpoznaje zgłoszenie pracownika, a po poprawieniu dat oznaczenie znika i pracownik traci przycisk usuwania

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Kolizja z zatwierdzonym grafikiem

### Overview

Lista planisty wskazuje zatwierdzone nieobecności, które nakładają się na zmianę tej osoby w zatwierdzonym grafiku, żeby planista mógł utworzyć nową wersję. Fazę można pominąć bez szkody dla pozostałych.

### Changes Required:

#### 1. Reguła kolizji

**File**: `src/lib/services/approved-collisions.ts` (nowy), `src/lib/services/approved-collisions.test.ts` (nowy)

**Intent**: Czysta funkcja, która dla nieobecności i zatwierdzonych grafików mówi, który wpis koliduje z którym grafikiem, tą samą arytmetyką co reguła `absence`.

**Contract**:

- Wejście: nieobecności (z `id`), grafiki `{ scheduleId, startDate, assignments, shifts }` z godzinami zmian z migawki zatwierdzenia, `today`. Wyjście: dla `id` nieobecności lista `{ scheduleId, startDate }` po dacie, potem `id`.
- Liczą się tylko nieobecności `approved` (każde źródło) i przypisania tej samej osoby; kolizja to nałożenie `shiftInterval` na `absenceInterval` (przedziały półotwarte, także noc z poprzedniego dnia i noc z ostatniego dnia grafiku).
- Grafik liczy się, póki trwa: ostatni dzień to szósty po początku, a przy nocnej zmianie tej osoby w ostatnim dniu siódmy; ostatni dzień nie może być wcześniejszy niż `today`.
- Przypisanie do zmiany spoza migawki jest pomijane.
- Testy: dni bez zmiany (brak kolizji), noc wchodząca w pierwszy dzień nieobecności, zmiana kończąca się równo o północy, grafik zakończony wczoraj z nocą i bez, `requested`/`rejected`, dwa grafiki, niezależność od kolejności.

#### 2. Odczyt istniejącymi funkcjami

**File**: `src/pages/absences/index.astro`, `src/lib/services/approved-collisions.ts`

**Intent**: Dostarczyć regule kompletne dane sesją planisty bez nowego modułu danych, bo tabele mają już swoich właścicieli (`schedules.ts`, `assignments.ts`, `approvals.ts`).

**Contract**:

- `listSchedules`, a z niego kandydaci: `status = approved`, `superseded = false`, `startDate >= today − 7` i dni od początku do siódmego po nim nakładające się na jakąś nieobecność `approved`. Wybór kandydatów jest czystą funkcją obok reguły kolizji, z testami.
- Dla każdego kandydata `listAssignments(supabase, id)` i `getApprovalShifts(supabase, id)`; każdy z nich już sprawdza kompletność odpowiedzi. Bez kandydatów żadnych dalszych zapytań.
- `today` to `warsawDate(new Date())`, nie dzisiejsza data UTC, której strona używa do widoku 12 miesięcy.
- Kolizje są „niesprawdzone” (bez odczytów per grafik), gdy kandydatów jest więcej niż 15 (limit 50 podzapytań na żądanie) albo lista z `listSchedules` jest obcięta i jej najstarszy `startDate` nie jest wcześniejszy niż `today − 7`.

#### 3. Lista planisty

**File**: `src/pages/absences/index.astro`

**Intent**: Wskazanie przy wpisie z drogą do grafiku; nieudane sprawdzenie nie może wyglądać jak brak kolizji.

**Contract**: W komórce dni i w karcie link „Koliduje z zatwierdzonym grafikiem <okres>” (`formatPeriod`) do `/schedules/<id>/assign`, po jednym na kolidujący grafik, z `aria-label` nazywającym osobę. Gdy odczyt zawiedzie albo kolizje są „niesprawdzone”, lista działa i ma uwagę „Nie udało się sprawdzić kolizji z zatwierdzonymi grafikami.”; błąd odczytu idzie do logu.

#### 4. Smoke

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć, kiedy wskazanie jest, a kiedy go nie ma.

**Contract**: Własne grafiki (`Smoke-<runId>-coll-*`, daty od dnia uruchomienia) i własny pracownik, którego nie ma w żadnej innej fiksturze, budowane po wszystkich asercjach o kolejności listy grafików i po `versionEmployeePageSteps`. Kolejność: budowa, zatwierdzenie, dopiero potem nieobecności (wpis „pracownika” zapisuje klucz service-role z `reported_by = employee`). Asercje: wskazanie przy nieobecności na zmianie (wpis pracownika i wpis planisty), brak przy dniu bez zmiany, przy szkicu i po zastąpieniu wersją bez tej zmiany. Istniejące wiersze sprawdzane przez `showsListedAbsence` nie mogą zacząć kolidować.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z testami reguły kolizji i odczytu
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami wskazania kolizji

#### Manual Verification:

- Zgłoszenie pracownika na dzień ze zmianą w zatwierdzonym grafiku pokazuje planiście link, który prowadzi do tego grafiku, a po zatwierdzeniu nowej wersji bez tej zmiany wskazanie znika

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 5: Dokumentacja i wdrożenie

### Overview

Zapisać nowe zasady i wydać zmianę na produkcję.

### Changes Required:

#### 1. Dokumentacja

**File**: `CLAUDE.md`, `README.md`, `context/foundation/roadmap.md`, `context/foundation/work-time-rules.md`

**Intent**: Poprawić zdania, które przestają być prawdą („employee has no policy”, planner-only), opisać zgłoszenia pracownika oraz nowe kroki smoke i zapisać rozstrzygnięcie o wadze zgłoszenia.

**Contract**:

- `CLAUDE.md`: akapity o nieobecnościach (`reported_by`, polityki, limit, przejęcie, trasa i strona, oznaczenia u planisty, kolizja, jeśli Faza 4 weszła) i opis `npm run smoke`.
- `README.md`: tabela tras (`/my-absences`, `/api/my-absences`), opis nieobecności (nie są już tylko dla planisty) i opis smoke.
- `roadmap.md`: przy niewiadomej S-13 dopisek „rozstrzygnięte 2026-11-30: zgłoszenie pracownika liczy się jak zatwierdzone”.
- `work-time-rules.md`, D7: obniżenie normy obejmuje także zgłoszenie pracownika bez akceptacji planisty.

#### 2. Wdrożenie

**File**: `context/deployment/deploy-plan.md`

**Intent**: Migracja przed kodem, potem sprawdzenie obu ról na produkcji i zapis wyniku.

**Contract**: `npx supabase db push`, `npx wrangler deploy` (po potwierdzeniu autora, bo to działania na produkcji); `wrangler tail` z czasem CPU `/absences` i `/my-absences`; testowe wpisy z produkcji usunięte; wynik dopisany do dokumentu.

### Success Criteria:

#### Automated Verification:

- `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą
- Pełny `npm run smoke` przechodzi na lokalnym stacku i preview
- CI na PR jest zielone

#### Manual Verification:

- Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera
- Na produkcji pracownik zgłasza i usuwa nieobecność, a planista widzi ją z oznaczeniem źródła
- Czas CPU nowych i zmienionych stron mieści się w limicie i jest zapisany w `deploy-plan.md`

---

## Testing Strategy

### Unit Tests:

- Reguły zgłoszenia (`own-absence.test.ts`): rodzaje, „dziś”, usuwalność, nakładanie.
- Reguła kolizji (`approved-collisions.test.ts`): noce, północ, koniec grafiku, statusy, wybór grafików do sprawdzenia i progi „niesprawdzone”.
- Dostęp (`access.test.ts`): dwie nowe ścieżki i nadal zamknięte `/api/absences*`.
- Moduły danych: nowy wariant błędu, filtr po osobie.

### Integration Tests:

- Smoke przez PostgREST (planista, pracownik, konto bez roli, anonim): to główny dowód izolacji.
- Smoke trasy i HTML obu ról.

### Manual Testing Steps:

1. Pracownik na telefonie: zgłoszenie od dziś, próba daty wczorajszej, nakładanie z urlopem wpisanym przez planistę, usunięcie.
2. Planista: oznaczenie źródła, poprawka dat, ponowne spojrzenie pracownika (brak przycisku).
3. Planista ze szkicem otwartym przed zgłoszeniem klika „Zatwierdź”: prośba o odświeżenie (409 `schedule_changed`).
4. Zatwierdzony grafik: wskazanie kolizji i nowa wersja.

## Performance Considerations

`/absences` zyskuje w Fazie 4 do `1 + 2N` zapytań (N: zatwierdzone, trwające grafiki nakładające się na zatwierdzone nieobecności, najwyżej 15); reguła jest liniowa w liczbie przypisań. Plan Workers Free daje 10 ms CPU i 50 podzapytań na żądanie, więc po wdrożeniu czas jest mierzony.

## Migration Notes

Migracja jest addytywna: istniejące wiersze dostają `reported_by = planner`, a stary kod ignoruje kolumnę. Polityki pracownika działają od `db push`, jeszcze przed wdrożeniem Workera (zapis możliwy wtedy tylko z pominięciem aplikacji). Wycofanie: wdrożyć poprzedniego Workera; aby zamknąć zapisy pracowników, nowa migracja usuwająca ich polityki `insert` i `delete`.

## References

- Roadmapa: `context/foundation/roadmap.md` (S-13), PRD FR-004, FR-005, FR-014
- Model nieobecności: `context/archive/2026-11-26-absence-entry/plan.md`
- Widok pracownika: `context/archive/2026-11-28-employee-own-schedule/plan.md`
- Wzorzec polityk: `supabase/migrations/20261020131134_role_helpers.sql:35-57`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza i model

#### Automated

- [x] 1.1 Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local` — 8304b6f
- [x] 1.2 `npm test` przechodzi — 8304b6f
- [x] 1.3 `npm run lint` i `npx astro check` przechodzą — 8304b6f
- [x] 1.4 `npm run build` przechodzi — 8304b6f
- [x] 1.5 `npm run smoke` przechodzi z nowymi krokami bazy (lokalny stack i preview) — 8304b6f

#### Manual

- [x] 1.6 Nieobecności sprzed migracji w lokalnej bazie mają `reported_by = planner`, a strony planisty działają jak przed zmianą — 8304b6f

### Phase 2: Zgłaszanie przez pracownika

#### Automated

- [x] 2.1 `npm test` przechodzi — e97957e
- [x] 2.2 `npm run lint` i `npx astro check` przechodzą — e97957e
- [x] 2.3 `npm run build` przechodzi — e97957e
- [x] 2.4 `npm run smoke` przechodzi z krokami trasy i strony pracownika — e97957e

#### Manual

- [x] 2.5 Na szerokości 360 px pracownik zgłasza L4, widzi ostrzeżenie przy nakładaniu, potwierdza i usuwa własne zgłoszenie; wpis planisty nie ma przycisku usuwania — e97957e
- [x] 2.6 Zgłoszenie na dzień ze zmianą w szkicu daje u planisty od razu krytyczne wskazanie i obniżoną normę — e97957e

### Phase 3: Źródło wpisu u planisty

#### Automated

- [x] 3.1 `npm test` przechodzi — 5225bd8
- [x] 3.2 `npm run lint` i `npx astro check` przechodzą — 5225bd8
- [x] 3.3 `npm run build` przechodzi — 5225bd8
- [x] 3.4 `npm run smoke` przechodzi z krokami oznaczenia źródła — 5225bd8

#### Manual

- [x] 3.5 Planista na liście (tabela i karty) rozpoznaje zgłoszenie pracownika, a po poprawieniu dat oznaczenie znika i pracownik traci przycisk usuwania — 5225bd8

### Phase 4: Kolizja z zatwierdzonym grafikiem

#### Automated

- [x] 4.1 `npm test` przechodzi z testami reguły kolizji i odczytu — 4ff8703
- [x] 4.2 `npm run lint` i `npx astro check` przechodzą — 4ff8703
- [x] 4.3 `npm run build` przechodzi — 4ff8703
- [x] 4.4 `npm run smoke` przechodzi z krokami wskazania kolizji — 4ff8703

#### Manual

- [x] 4.5 Zgłoszenie pracownika na dzień ze zmianą w zatwierdzonym grafiku pokazuje planiście link, który prowadzi do tego grafiku, a po zatwierdzeniu nowej wersji bez tej zmiany wskazanie znika — 4ff8703

### Phase 5: Dokumentacja i wdrożenie

#### Automated

- [x] 5.1 `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą — cd1d100
- [x] 5.2 Pełny `npm run smoke` przechodzi na lokalnym stacku i preview — cd1d100
- [x] 5.3 CI na PR jest zielone — cd1d100

#### Manual

- [x] 5.4 Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera — c3f29e1
- [x] 5.5 Na produkcji pracownik zgłasza i usuwa nieobecność, a planista widzi ją z oznaczeniem źródła — c3f29e1
- [x] 5.6 Czas CPU nowych i zmienionych stron mieści się w limicie i jest zapisany w `deploy-plan.md` — c3f29e1
