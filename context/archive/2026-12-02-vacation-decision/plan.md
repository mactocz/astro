# Vacation decision Implementation Plan

## Overview

Wycinek S-15 z roadmapy (FR-007, US-01): planista akceptuje albo odrzuca wniosek urlopowy i przed decyzją widzi jego wpływ na grafik. Zaakceptowany urlop jest od razu kolizją krytyczną (reguły już to potrafią), odrzucony przestaje się liczyć. Pracownik widzi wynik na „Moje nieobecności”, a na „Mój grafik” dostaje dopisek przy zmianie, która wypada w czasie zatwierdzonej nieobecności. Planista na stronie zatwierdzonego grafiku widzi osobno zmiany kolidujące z nieobecnościami (dodane do fazy 3 decyzją autora z 2026-12-03, po ręcznym sprawdzeniu fazy 2).

Dwie definicje obowiązują w całym planie:

- **Czekający wniosek** (bez zmian od S-14): wiersz `absences` z `type = vacation` i `status = requested`.
- **Wniosek urlopowy** (czekający albo rozstrzygnięty): `type = vacation` oraz (`status = requested` lub `reported_by = employee`). Urlop wpisany przez planistę (`reported_by = planner`, `approved`) nie jest wnioskiem.

## Current State Analysis

- Statusy `approved`, `requested`, `rejected` są już obsłużone w regułach, normie, generatorze, znacznikach i zatwierdzaniu (`src/lib/services/absence.ts:82-104`). Brakuje tylko zapisu statusu.
- Żadna sesja nie ma grantu na `status`; polityki planisty nie patrzą na wiersz (`supabase/migrations/20261126204500_absences.sql:43-62`).
- Wyzwalacz `absences_keep_pending_requests` chroni wniosek tylko, dopóki czeka, i tylko przed zmianą (`supabase/migrations/20261201120000_vacation_requests.sql:100-122`). Po decyzji planista mógłby zwykłym `PUT` zmienić rodzaj lub dni; odrzucony wiersz przerobiony na L4 zostałby `rejected` i reguły by go pominęły.
- `DELETE /api/absences/[id]` usuwa bez względu na status, a zero usuniętych wierszy odpowiada 200 (`src/pages/api/absences/[id].ts:48-66`).
- Pracownik nie usunie rozstrzygniętego urlopu (`20261201120000_vacation_requests.sql:49-58`), a karty na `/my-absences` już pokazują „Zatwierdzona” i „Odrzucona” bez przycisku (`src/lib/services/own-absence.ts:93-102`).
- Strona `/absences/<id>` czekającego wniosku pokazuje go bez formularza, z przyciskiem „Usuń wniosek” i zdaniem, że decyzji jeszcze nie ma (`src/pages/absences/[id].astro:33-48`, `:87-114`).
- Nic nie pokazuje wpływu przed decyzją: `approved-collisions.ts` bierze tylko zatwierdzone nieobecności i zatwierdzone, niezastąpione grafiki (`:45-71`, `:105-136`).
- „Mój grafik” nie czyta nieobecności (`src/pages/my-schedule.astro`).
- Strona zatwierdzonego grafiku pokazuje wyłącznie zapis zatwierdzenia i nie czyta nieobecności (`src/pages/schedules/[id]/assign.astro:52-68`), więc urlop zaakceptowany po zatwierdzeniu nie jest na niej widoczny.
- Kroki smoke, w których planista usuwa wniosek, przestaną być prawdziwe (`scripts/smoke.mjs:8559-8563`, `:9590-9615`), podobnie treść strony wniosku (`:9491-9506`) i komunikat odmowy (`:8189-8193`).

## Desired End State

- Na `/absences/<id>` czekającego wniosku planista widzi kolidujące zmiany tej osoby w szkicach i zatwierdzonych grafikach, z obsadą po jej zdjęciu (bez innych osób z zatwierdzoną nieobecnością w czasie zmiany), oraz przyciski „Zaakceptuj” i „Odrzuć” z potwierdzeniem.
- Akceptacja zostawia przypisania w grafikach: szkic dostaje krytyczne naruszenie, zatwierdzony grafik poprawia się nową wersją.
- Decyzja jest ostateczna i działa też dla minionych dni. Wniosku (czekającego i rozstrzygniętego) planista nie zmieni i nie usunie, także z pominięciem aplikacji.
- Pracownik widzi „Status: Zatwierdzona” albo „Status: Odrzucona”; czekający wniosek nadal może wycofać.
- Na „Mój grafik” zmiana w czasie zatwierdzonej nieobecności (każdego rodzaju) ma dopisek.
- Strona obowiązującego zatwierdzonego grafiku wymienia zmiany kolidujące z zatwierdzonymi nieobecnościami, a zapis zatwierdzenia pozostaje bez zmian.
- Nieobecności, które nie są wnioskiem urlopowym (wpisy planisty oraz zgłoszone przez pracownika L4 i inne), edytuje się i usuwa jak dotąd.

Weryfikacja: `npm test`, `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke` na lokalnym stacku oraz przejście obu ról w przeglądarce.

### Key Discoveries:

- Zmiana samego `status` przechodzi przez istniejące wyzwalacze: oba wyzwalacze `before update` patrzą tylko na rodzaj i dni (`20261201120000_vacation_requests.sql:113-122`, `20261130120000_employee_absences.sql:96-115`).
- Wzorzec funkcji `security definer`: rola jako pierwsza instrukcja, blokada wiersza, kody `PTxyz`, `execute` tylko dla `authenticated` (`supabase/migrations/20261129120000_schedule_versions.sql:48-182`).
- Odmowa usunięcia musi być wyzwalaczem, nie polityką: polityka zamienia `delete` w cichy brak działania, który aplikacja czyta jako „już usunięte” (`src/lib/absences.ts:244-258`).
- Klucz service-role (sprzątanie smoke, kaskada z `employees`) nie ma roli planisty, więc warunek `public.is_planner()` w wyzwalaczu go nie dotyka.
- `schedule_assignments` wiąże się z `schedule_staffing` złożonym kluczem obcym (`20261124152716_schedule_assignments.sql:19-22`), więc obsadę i przypisania wielu grafików da się odczytać jednym zapytaniem z zagnieżdżeniem. Do potwierdzenia na lokalnym stacku krokiem smoke.
- Wersje jednej serii mają ten sam `start_date`, a widok `schedule_summaries` liczy `superseded` (`20261129120000_schedule_versions.sql`).
- `schedule_approval_shifts` ma klucz obcy bezpośrednio do `schedules` (`20261127084657_schedule_approval.sql:99`), więc zagnieżdża się pod grafikiem, nie pod `schedule_approvals`.
- Kolizję liczy się tak jak reguła `absence`: `shiftInterval` (`src/lib/services/work-hours.ts`), `absenceInterval` i `rangesOverlap` (`src/lib/services/absence.ts:220-237`).
- `listAbsencesOverlapping` (`src/lib/absences.ts:173-185`) daje nieobecności wszystkich osób z kontrolą kompletności odczytu, więc nadaje się do sprawdzenia, kto jeszcze jest nieobecny.
- `approve_schedule` porównuje nieobecności razem ze statusem (`20261127084657_schedule_approval.sql:403-425`), więc otwarty grafik po decyzji dostanie `schedule_changed`. Nic nie trzeba zmieniać.

## What We're NOT Doing

- Cofania i zmiany decyzji; edycji ani usuwania wniosku przez planistę. Błędnie zaakceptowanego urlopu aplikacja nie cofnie (decyzja autora z 2026-12-02).
- Usuwania ani zmieniania przypisań przy akceptacji; blokowania akceptacji z powodu kolizji.
- Podglądu normy tygodniowej, godzin i pozostałych reguł przed decyzją; grafików, w których osoba jest tylko na liście osób.
- Zapisywania daty, osoby i uzasadnienia decyzji; e-maili i powiadomień dla pracownika.
- Limitu odrzuconych wniosków (przyjęte ryzyko).
- Przycisków decyzji na liście nieobecności i w panelu; nowych odczytów na `/absences` i `/planner`.
- Zmian w silniku reguł, generatorze, zatwierdzaniu, `my_schedule`, `access.ts` i w stronie `/my-absences`.
- Przeliczania ani zmiany zapisu zatwierdzenia (wskazań, godzin); uwagi o kolizjach na liście grafików.
- Nowych kolumn i grantów; testów komponentów React; optymalizacji czasu CPU.

## Implementation Approach

Od bazy na zewnątrz, jak w S-14. Status zapisuje jedna funkcja SQL `decide_leave_request`, która zna tylko przejście „Wnioskowana” → „Zatwierdzona” lub „Odrzucona”; żadna sesja nadal nie ma grantu na `status`. Dwa wyzwalacze trzymają wniosek przed zmianą i usunięciem przez planistę. Wpływ na grafik to czysta funkcja nad grafikami z okna wniosku, w których ta osoba ma zmiany, liczona tylko na stronie wniosku, bez silnika reguł. Dopisek u pracownika to ten sam rachunek kolizji nad jego własnymi nieobecnościami.

Fazy 1 i 2 razem spełniają FR-007. Gdyby zabrakło czasu przed 2026-12-06, odciąć można tylko fazę 3.

## Critical Implementation Details

- **Kolejność wdrożenia**: `npx supabase db push` przed `npx wrangler deploy`. Między nimi stary przycisk „Usuń wniosek” odpowiada błędem 500, a decyzji jeszcze nie ma w interfejsie.
- **Środowisko lokalne**: worktree nie ma `node_modules` (`npm ci`) ani `.dev.vars`. `.dev.vars` powstaje z `npx supabase status -o env`, nigdy z wartości hostowanych z głównego checkoutu. Lokalny stack jest wspólny i uruchamia się go z głównego katalogu. Migrację nakłada `npx supabase migration up --local`; `db reset` tylko po zgodzie autora.
- **Dane testowe nie znikną z aplikacji**: rozstrzygniętego wniosku nie usunie ani planista, ani pracownik. Smoke sprząta kluczem service-role w tym samym bloku (dalsze kroki czytają dokładne zbiory), a testowy wniosek na produkcji autor usuwa w edytorze SQL Supabase.

## Phase 1: Baza i trasa decyzji

### Overview

Planista dostaje w bazie i w API jedyną drogę decyzji, a wniosek przestaje być edytowalny i usuwalny.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261202120000_vacation_decisions.sql` (nowy)

**Intent**: Dodać zapis decyzji i zamknąć każdą inną zmianę wniosku przez planistę.

**Contract**:

- Funkcja `public.decide_leave_request(p_absence_id uuid, p_decision text) returns void`, `security definer`, `set search_path = ''`, `execute` tylko dla `authenticated`. Kolejność odmów: `42501` nie planista (pierwsza instrukcja); `PT422` decyzja `NULL` albo inna niż `approved` / `rejected` (samo `not in` przepuściłoby `NULL`); wiersz czytany `for update`; `PT404` brak wiersza; `PT409` to nie jest czekający wniosek. Potem zmienia wyłącznie `status`. Komunikaty zaczynają się od `decide_leave_request:`.
- Wyzwalacz i funkcja `absences_keep_pending_requests` usunięte. Nowa funkcja `public.absences_keep_leave_requests()` (`security invoker`) rzuca `PT409` z komunikatem `absences: a leave request cannot be changed or removed`.
- Dwa wyzwalacze `before update` i `before delete` na `absences`, oba z warunkiem: `public.is_planner()` i stary wiersz jest wnioskiem urlopowym (`old.type = 'vacation' and (old.status = 'requested' or old.reported_by = 'employee')`). Wyzwalacz zmiany działa tylko, gdy różni się któreś z `type`, `start_date`, `end_date`, więc sama zmiana statusu i zapis bez zmian przechodzą.
- Polityki, granty i kolumny bez zmian. Komentarz w stylu istniejących migracji.

#### 2. Definicje, typy i moduł danych

**File**: `src/lib/services/absence.ts`, `src/types.ts`, `src/lib/absences.ts`, `src/lib/services/absence.test.ts`, `src/lib/absences.test.ts`

**Intent**: Jedna definicja wniosku urlopowego, zapis decyzji i rozpoznanie nowej odmowy.

**Contract**:

- `isLeaveRequest({ type, status, reportedBy }): boolean` według definicji z Overview; `parseLeaveDecision(raw: unknown)` daje `"approved"`, `"rejected"` albo `undefined`; typ `LeaveDecision`.
- `decideLeaveRequest(supabase, id, decision)`: `{ ok: true }` albo `not_found` (także id niebędące UUID, bez zapytania, i `PT404`), `already_decided` (`PT409`), `failed`.
- `updateAbsence` i `deleteAbsence` zwracają `request_locked` dla `PT409` (zastępuje `request_pending`).
- Komentarze, które mówią, że status pisze tylko baza przy wstawieniu i klucz service-role, wymieniają funkcję decyzji.
- Testy: wszystkie połączenia rodzaju, statusu i źródła dla `isLeaveRequest`; mapowanie kodów w module danych.

#### 3. Trasy i hooki

**File**: `src/pages/api/absences/[id]/decision.ts` (nowy), `src/pages/api/absences/[id].ts`, `src/components/hooks/useAbsenceForm.ts`, `src/components/hooks/useDeleteAbsence.ts`, `src/lib/services/access.test.ts`

**Intent**: Trasa decyzji tylko dla planisty i jasna odmowa dla nieaktualnej strony.

**Contract**:

- `POST /api/absences/[id]/decision`, ciało `{ decision: "approved" | "rejected" }`: 200 `{ ok: true }`, 415 lub 400 złe ciało, 422 `invalid_body`, 404 `not_found`, 409 `already_decided`, 503 `not_configured`, 500 `failed`; wszystkie z `no-store`, `prerender = false`.
- `PUT /api/absences/[id]`, który zmieniłby rodzaj lub dni wniosku, oraz `DELETE` wniosku odpowiadają 409 `{ error: "request_locked" }`; zapis bez zmian odpowiada 200 jak dziś. Odmawia baza, trasa nie sprawdza tego sama. `DELETE` nadal odpowiada 200 dla wiersza, którego nie ma.
- Hooki przy 409 `request_locked`: „To jest wniosek o urlop i nie można go zmienić. Odśwież stronę.” oraz „To jest wniosek o urlop i nie można go usunąć. Odśwież stronę.”
- `access.ts` bez zmian (domyślna odmowa); przypadek nowej ścieżki w `access.test.ts`.

#### 4. Smoke bazy i tras

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić przez PostgREST i API nowe prawo i jego granice, z odmowami asertowanymi po przyczynie (status, `code`, komunikat).

**Contract**:

- Funkcja przez RPC: planista akceptuje i odrzuca (wiersz zachowuje `reported_by = employee`); druga decyzja 409 / `PT409`; nieznane id 404 / `PT404`; inna decyzja i `NULL` 422 / `PT422`; decyzja o wpisie planisty i o czekającym L4 z klucza service-role 409; pracownik i konto bez roli 403 / `42501`; anonim odmowa. Po każdej odmowie wiersz bez zmian.
- Planista nie zmienia rodzaju ani dni i nie usuwa wniosku czekającego, zaakceptowanego i odrzuconego (409 / `PT409`); zapis bez zmian przechodzi; własny urlop planisty nadal da się zmienić i usunąć. Kroki `:8189-8193` i `:8559-8563` dostają nowy komunikat i odmowę.
- Dotychczasowe asercje 42501 na zapis `status` przechodzą bez zmian.
- Po akceptacji limit wniosków zwalnia miejsce, a pracownik nie usunie wiersza.
- Trasy: macierz bramki (`deniedAbsenceCalls`) z nową ścieżką; odpowiedzi trasy decyzji; `PUT` zmieniający wniosek i `DELETE` wniosku 409 `request_locked`. W `plannerRequestSteps` usunięcie (`:9590-9615`) zastępuje decyzja przez API: licznik maleje o jeden, a pracownik widzi kartę „Status: Zatwierdzona” bez „Usuń”.
- Każdy blok sprząta swoje wnioski kluczem service-role.

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local`
- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z nowymi krokami bazy i tras (lokalny stack i preview)

#### Manual Verification:

- Istniejące nieobecności w lokalnej bazie są bez zmian, a urlop wpisany przez planistę nadal da się edytować i usunąć w aplikacji

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie. Checkboxy są tylko w sekcji `## Progress`. Do fazy 2 przycisk „Usuń wniosek” na stronie wniosku pokazuje odmowę.

---

## Phase 2: Strona wniosku z wpływem na grafik

### Overview

Planista widzi, co urlop zrobi z grafikami, i decyduje na tej samej stronie.

### Changes Required:

#### 1. Reguła wpływu

**File**: `src/lib/services/vacation-impact.ts`, `src/lib/services/vacation-impact.test.ts` (nowe), `src/types.ts`

**Intent**: Czysta funkcja, która z grafików z okna wniosku wybiera zmiany tej osoby kolidujące z urlopem.

**Contract**:

- Okno odczytu: grafiki ze `start_date` od `startDate - 7` do `endDate` wniosku (zmiana nocna ostatniego dnia wcześniejszego grafiku może wejść w pierwszy dzień urlopu).
- Wynik: lista grafików (id, `startDate`, etykieta, status, wersja), każdy z kolidującymi zmianami (dzień rozpoczęcia, nazwa, godziny, czy kończy się następnego dnia, wymagana obsada, obsada po zdjęciu tej osoby). Grafik bez kolidującej zmiany nie wchodzi do wyniku.
- Wynik podaje też liczbę kolidujących zmian jako liczbę różnych par dzień + zmiana, więc ta sama zmiana z obowiązującej wersji i ze szkicu nowej liczy się raz.
- Kolizja jak w regule `absence`: wspólna chwila zmiany i całych dni urlopu; zmiana kończąca się o 00:00 w pierwszym dniu urlopu nie koliduje.
- Godziny i nazwy: zatwierdzony grafik z migawki zatwierdzenia, szkic ze słownika. Zastąpione wersje nie wchodzą; szkic nowej wersji i obowiązująca wersja wchodzą oba. Zmiana bez godzin w migawce jest pomijana.
- Minione grafiki z okna wchodzą (decyzja może dotyczyć minionych dni).
- Obsada po zdjęciu: przypisani w komórce bez tej osoby i bez osób, których zatwierdzona nieobecność (każdego rodzaju) nakłada się na tę zmianę. Czekające wnioski innych osób nie są odejmowane. Funkcja dostaje te nieobecności jako wejście.
- Opis obsady: „po zdjęciu tej osoby: 1 z 2, brakuje 1”, „2 z 2, komplet”, „3 z 2, nadmiar 1” po tym samym początku; gdy odjęto też innych, na końcu „(nieobecne także: N)”.
- Uwaga o terminie (dzień w Warszawie): „Dni tego wniosku już minęły.” gdy `endDate < dziś`; „Część dni tego wniosku już minęła.” gdy tylko `startDate < dziś`.
- Porządek: grafiki po `startDate`, potem id; zmiany po dniu, godzinie rozpoczęcia, id zmiany. Test `expectDeterministic`, noce na obu krawędziach, daty przy granicy 2020 i 2099.

#### 2. Odczyt

**File**: `src/lib/vacation-impact.ts`, `src/lib/vacation-impact.test.ts` (nowe)

**Intent**: Jeden moduł czyta dane podglądu na sesji planisty, zaczynając od zmian tej osoby.

**Contract**:

1. Przypisania tej osoby (`schedule_assignments` po `employee_id`) w grafikach z okna dat, filtrowane przez `schedule_staffing` → `schedules.start_date`, z dokładną liczbą i `assertExactCount`. Bez przypisań dalsze zapytania nie idą. Filtr po zagnieżdżonej kolumnie potwierdza smoke.
2. `schedule_summaries` tylko dla tych grafików, bez `superseded`, w porządku (`start_date`, `id`), najwyżej 30 (`IMPACT_SCHEDULES_LIMIT`) i jeden ponad, żeby wykryć obcięcie.
3. Jednym zapytaniem dla tych id: `schedule_staffing` z `shifts` i `schedule_assignments` oraz `schedule_approval_shifts`. Rzuca, gdy brakuje grafiku albo któregoś z przypisań z kroku 1 (dla zachowanych grafików).
4. `listAbsencesOverlapping` od dnia przed wnioskiem do dnia po nim (tak daleko sięgają kolidujące zmiany); liczą się tylko zatwierdzone.

Każdy błąd i niepełny odczyt rzuca, więc strona pokazuje, że wpływu nie udało się sprawdzić.

#### 3. Strona wniosku i decyzja

**File**: `src/pages/absences/[id].astro`, `src/components/absences/LeaveDecision.tsx` (nowy), `src/components/hooks/useLeaveDecision.ts` (nowy), `src/components/absences/DeleteAbsenceButton.tsx`

**Intent**: Strona każdego wniosku urlopowego jest tylko do odczytu; czekający ma podgląd i dwa przyciski.

**Contract**:

- Gałąź wniosku wybiera `isLeaveRequest`: tytuł i `h1` „Wniosek o urlop”, osoba, rodzaj, dni, `data-absence-status`, oznaczenie źródła bez uwagi o przejęciu wpisu; bez formularza i bez sekcji usuwania. `DeleteAbsenceButton` traci właściwość `isRequest`.
- Czekający: „Wniosku nie można edytować ani usunąć: możesz go zaakceptować albo odrzucić.”, uwaga o terminie. Rozstrzygnięty: „Wniosek jest rozpatrzony: nie można go zmienić ani usunąć.”
- Sekcja „Wpływ na grafik” (`data-impact`, renderowana na serwerze) dla czekającego i zaakceptowanego, nie dla odrzuconego: grupy po grafikach z linkiem do `/schedules/<id>/assign`, okresem, „Szkic” lub „Zatwierdzony” i numerem wersji powyżej 1. Gdy jest zatwierdzony grafik: „W zatwierdzonym grafiku zmiana zostaje, dopóki nie zatwierdzisz nowej wersji.” Bez kolizji: „Ta osoba nie ma zmian w dniach wniosku w szkicach ani w zatwierdzonych grafikach.” Po obcięciu: „Nie sprawdzono wszystkich grafików: sprawdzono pierwsze 30.”, a zdanie o braku kolizji nie jest wtedy pokazywane. Po błędzie: „Nie udało się sprawdzić wpływu na grafik. Odśwież stronę, aby zaakceptować wniosek.”, przy zaakceptowanym wniosku „Nie udało się sprawdzić wpływu na grafik. Odśwież stronę.” (błąd idzie też do logu).
- Wyspa decyzji tylko dla czekającego: „Zaakceptuj” i „Odrzuć”, każdy z potwierdzeniem w dwóch krokach według wzorca `DeleteAbsenceButton` (fokus na „Anuluj”, powrót fokusu, `aria-disabled` w locie).
- Pytanie akceptacji: „Zaakceptować wniosek: <osoba, rodzaj, dni>? Kolidujące zmiany: N. Przypisania zostają w grafikach. Decyzji nie można cofnąć, a wniosku nie będzie można zmienić ani usunąć.” N to liczba z reguły wpływu (różne pary dzień + zmiana), nie liczba wierszy listy. Po obcięciu dochodzi „Nie sprawdzono wszystkich grafików.” Pytanie odrzucenia: „Odrzucić wniosek: …? Decyzji nie można cofnąć, a wniosku nie będzie można zmienić ani usunąć.” Przyciski „Tak, zaakceptuj”, „Tak, odrzuć”, „Anuluj”.
- „Zaakceptuj” jest nieaktywne, gdy wpływu nie udało się sprawdzić (obcięcie go nie wyłącza); „Odrzuć” działa zawsze.
- Po 200 strona ładuje się ponownie. 409: „Ten wniosek jest już rozpatrzony. Odśwież stronę.” 404: „Tego wniosku już nie ma: pracownik mógł go wycofać. Odśwież stronę.” 401 i 403: „Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.” Inne i brak odpowiedzi: „Nie udało się zapisać decyzji. Odśwież stronę i sprawdź status.”
- `Cache-Control: no-store` zostaje; adres e-mail nie trafia na stronę.

#### 4. Lista, panel i smoke stron

**File**: `src/pages/absences/index.astro`, `src/pages/planner/index.astro`, `scripts/smoke.mjs`

**Intent**: Teksty listy i panelu mówią o rozpatrywaniu, a smoke przypina nową stronę.

**Contract**:

- Link wiersza to „Podgląd” dla każdego wniosku (`isLeaveRequest`), „Edytuj” dla pozostałych. Widok `?requests=1`, licznik i sprawdzanie kolizji bez zmian (zaakceptowany urlop obejmuje je sam).
- Opis karty „Nieobecności”: „Urlopy, zwolnienia lekarskie (L4), inne nieobecności i wnioski o urlop osób z zespołu. Wpisy poprawiaj i usuwaj, wnioski rozpatruj.”
- Smoke: `showsRequestPage` w nowym brzmieniu; fikstura z grafikiem szkicowym i zatwierdzonym, w której podgląd pokazuje dokładne zmiany i obsadę (także z inną osobą z tej samej komórki, która ma zatwierdzoną nieobecność), a nie pokazuje grafiku, gdzie osoba jest tylko na liście; strony zaakceptowanego i odrzuconego; po akceptacji szkic ma krytyczne naruszenie `absence`.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami strony wniosku i wpływu

#### Manual Verification:

- Strona czekającego wniosku pokazuje kolidujące zmiany szkicu i zatwierdzonego grafiku z obsadą po zdjęciu osoby, a linki prowadzą do właściwych grafików
- Po akceptacji szkic ma krytyczne naruszenie, a pracownik widzi „Status: Zatwierdzona”; po odrzuceniu ostrzeżenie znika, a pracownik widzi „Status: Odrzucona”
- Potwierdzenie decyzji da się obsłużyć z klawiatury, a strona czytelnie mieści się na wąskim ekranie

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Dopisek na „Mój grafik”

### Overview

Pracownik widzi przy zmianie, że wypada w czasie jego zatwierdzonej nieobecności, a planista widzi te kolizje na stronie zatwierdzonego grafiku.

### Changes Required:

#### 1. Reguła i strona

**File**: `src/lib/services/my-schedule.ts`, `src/lib/services/my-schedule.test.ts`, `src/lib/services/absence.ts`, `src/types.ts`, `src/pages/my-schedule.astro`

**Intent**: Policzyć kolizję zmiany z własnymi nieobecnościami i opisać ją słowami pod zmianą.

**Contract**:

- `buildMyWeeks` przyjmuje opcjonalnie nieobecności pracownika; `MyScheduleShift` dostaje rodzaj kolidującej nieobecności albo `null`.
- Liczy się tylko zatwierdzona nieobecność (`isAbsenceConfirmed`), każdego rodzaju i od każdego autora; kolizja jak w regule `absence`. Przy kilku wygrywa najsilniejsza według `compareStrength` z `src/lib/services/absence.ts` (wyeksportowany, bez drugiej kopii kolejności). Zmiana bez godzin nie ma dopisku.
- Dopisek (`data-shift-absence`): „W tym czasie masz zatwierdzoną nieobecność: urlop.” (rodzaj małą literą, „L4” zostaje). Tekst, nie sam kolor. Suma godzin i dni bez zmian.
- Strona czyta nieobecności powiązanego pracownika (`listAbsencesPage` z `employeeId` i `endingFrom` równym początkowi odczytu grafików), w obu widokach. Planista i konto bez powiązania: bez odczytu.
- Gdy odczyt się nie uda albo jest obcięty, grafik się pokazuje z uwagą „Nie udało się sprawdzić Twoich nieobecności.”

#### 2. Kolizje na stronie zatwierdzonego grafiku

**File**: `src/lib/services/approved-collisions.ts`, `src/lib/services/approved-collisions.test.ts`, `src/pages/schedules/[id]/assign.astro`

**Intent**: Planista widzi na zatwierdzonym grafiku, które zmiany kolidują z nieobecnością zatwierdzoną później, bez ruszania zapisu zatwierdzenia.

**Contract**:

- Czysta funkcja: przypisania zatwierdzonego grafiku, zmiany i osoby z migawki zatwierdzenia oraz nieobecności; wynik to teksty z `absenceViolations` (`src/lib/services/rules.ts`) dla zatwierdzonych nieobecności (każdego rodzaju i autora), w porządku reguł, takie jak w szkicu. Pozostałe reguły nie są liczone. Czekające i odrzucone nie wchodzą. Test `expectDeterministic`, zmiana nocna na krawędzi.
- Strona czyta `listAbsencesOverlapping` od pierwszego dnia grafiku do dnia po ostatnim (okno jak dla szkicu).
- Osobna sekcja `data-after-approval` pod panelem wersji: nagłówek „Kolizje z nieobecnościami”, zdanie „Zapis zatwierdzenia się nie zmienia; obsadę poprawisz w nowej wersji grafiku.” i lista pozycji. Bez słowa „Krytyczne”, bez `role="alert"`, ikona z `aria-hidden`. Bez kolizji sekcji nie ma.
- Zastąpiona wersja i szkic nie mają tej sekcji. Dni minione liczą się jak inne.
- Błąd lub niepełny odczyt nie zasłania grafiku: sekcja mówi „Nie udało się sprawdzić kolizji z nieobecnościami.”, błąd idzie do logu.
- Tabela, wskazania, godziny, panel wersji i `Cache-Control: no-store` bez zmian; adres e-mail osoby nie trafia na stronę.

#### 3. Smoke

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć dopisek i sekcję kolizji oraz ich brak.

**Contract**: Na osobnych fiksturach zatwierdzonego grafiku (nieobecności dodane po zatwierdzeniu i sprzątnięte w tym samym bloku): dopisek przy urlopie i L4, zmiana nocna wchodząca w pierwszy dzień, brak dopisku dla wniosku czekającego i odrzuconego oraz dla dnia bez kolizji. Istniejące kroki `/my-schedule` przechodzą bez zmian. Na stronie zatwierdzonego grafiku: dokładne pozycje sekcji kolizji po dodaniu nieobecności, brak sekcji bez kolizji, dla wniosku czekającego i odrzuconego oraz dla zastąpionej wersji. Kroki, które sprawdzają, że późniejsza nieobecność nie zmienia zatwierdzonego grafiku, dalej to sprawdzają dla zapisu zatwierdzenia.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami dopisku

#### Manual Verification:

- Na szerokości 360 px dopisek stoi przy właściwej zmianie i nie rozsuwa układu
- Zatwierdzony grafik z zaakceptowanym urlopem wymienia kolidującą zmianę w osobnej sekcji, a tabela i zapisane wskazania są bez zmian

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Dokumentacja i wdrożenie

### Overview

Zapisać nowe zasady i wydać zmianę na produkcję.

### Changes Required:

#### 1. Dokumentacja

**File**: `CLAUDE.md`, `AGENTS.md`, `README.md`, `context/foundation/roadmap.md`

**Intent**: Poprawić zdania, które przestają być prawdą, i opisać decyzję.

**Contract**:

- `CLAUDE.md`: akapity o nieobecnościach, wnioskach i „Mój grafik” (definicja wniosku, funkcja decyzji, wyzwalacze, wpływ na grafik, dopisek, sekcja kolizji na zatwierdzonym grafiku jako wyjątek od „zatwierdzony grafik nie czyta żywych danych”), liczba funkcji `security definer` (sześć) i opis `npm run smoke`.
- `AGENTS.md`: zdania, że `status` nie pisze żadna sesja, że `rejected` pochodzi tylko z klucza service-role i że stronę wniosku można tylko usunąć.
- `README.md`: wiersze tras `/absences`, `/absences/[id]`, `/api/absences/[id]`, nowy `/api/absences/[id]/decision`, `/my-schedule`, opis nieobecności i smoke.
- `roadmap.md`: przy S-15 rozstrzygnięcia z 2026-12-02 (bez usuwania i edycji wniosku, brak limitu odrzuconych, nowe zdanie na stronie wniosku) i wynik pomiaru CPU.

#### 2. Wdrożenie

**File**: `context/deployment/deploy-plan.md`

**Intent**: Migracja przed kodem, pomiar CPU osobno dla tras, sprawdzenie obu ról i zapis wyniku.

**Contract**: Przed wdrożeniem `wrangler tail` z czasem CPU osobno dla `/planner` i `/absences` (stary kod, punkt odniesienia). Potem `npx supabase db push` i `npx wrangler deploy`, po potwierdzeniu autora. Po wdrożeniu czas CPU osobno dla `/planner`, `/absences`, `/absences/<id>` czekającego wniosku i `/my-schedule`. Testowe wnioski usunięte w edytorze SQL. Wynik dopisany do dokumentu.

### Success Criteria:

#### Automated Verification:

- `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą
- Pełny `npm run smoke` przechodzi na lokalnym stacku i preview
- CI na PR jest zielone

#### Manual Verification:

- Czas CPU `/planner` i `/absences` zmierzony osobno przed wdrożeniem
- Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera
- Na produkcji pracownik składa wniosek, planista go rozstrzyga, pracownik widzi status; testowe dane usunięte
- Czas CPU zmienionych stron po wdrożeniu zapisany w `deploy-plan.md`, bez `exceededCpu`

---

## Testing Strategy

### Unit Tests:

- Definicja wniosku i parsowanie decyzji (`absence.test.ts`).
- Moduł danych (`absences.test.ts`): kody funkcji decyzji, `request_locked` przy zmianie i usunięciu.
- Wpływ na grafik (`vacation-impact.test.ts`): noce na krawędziach, migawka a słownik, obsada (także bez innych nieobecnych), porządek, uwaga o terminie; odczyt: brak przypisań, obcięcie, niepełna odpowiedź i brakujące przypisanie.
- Dopisek (`my-schedule.test.ts`): statusy, rodzaje, noce, wybór jednej z kilku nieobecności.
- Kolizje zatwierdzonego grafiku (`approved-collisions.test.ts`): tylko zatwierdzone nieobecności, noce na krawędziach, porządek.

### Integration Tests:

- Smoke przez PostgREST i RPC (planista, pracownik, konto bez roli, anonim): główny dowód, że decyzja i blokady trzymają się bez aplikacji.
- Smoke tras i HTML obu ról.

### Manual Testing Steps:

1. Wniosek na dni ze zmianą w szkicu i w zatwierdzonym grafiku: podgląd, akceptacja, krytyczne naruszenie w szkicu, link o kolizji na liście, dopisek u pracownika.
2. Odrzucenie innego wniosku: status po obu stronach, brak ostrzeżenia w szkicu.
3. Wniosek na minione dni (wstawiony kluczem service-role): uwaga o terminie, decyzja działa.
4. Dwie karty: decyzja w jednej, potem w drugiej (komunikat o rozpatrzonym wniosku).
5. Pracownik wycofuje wniosek, planista klika „Zaakceptuj” na otwartej stronie (komunikat, że wniosku już nie ma).

## Performance Considerations

Mediana CPU na produkcji to 9,66 ms przy limicie 10 ms planu Workers Free, p99 38,33 ms (`context/deployment/deploy-plan.md`). Dlatego podgląd liczy się tylko na stronie jednego wniosku, bez silnika reguł, a `/absences` i `/planner` nie dostają nowych odczytów. Strona wniosku robi najwyżej cztery dodatkowe zapytania (razem około 7 z 50 podzapytań) i czyta w całości tylko grafiki, w których ta osoba ma zmiany; `/my-schedule` jedno, a strona zatwierdzonego grafiku jedno (odczyt nieobecności; liczona jest tylko reguła `absence`).

## Migration Notes

Migracja nie zmienia danych, a aplikacja nie dawała dotąd sposobu na zaakceptowanie ani odrzucenie wniosku, więc nie ma czego przekształcać. Wycofanie: wdrożyć poprzedniego Workera; aby przywrócić planiście usuwanie wniosków i dawną blokadę, nowa migracja odtwarza wyzwalacz z S-14 i usuwa funkcję decyzji. Rozstrzygnięte wnioski zostają.

## References

- Roadmapa: `context/foundation/roadmap.md` (S-15), PRD FR-007, FR-014, US-01
- Wnioski urlopowe: `context/archive/2026-12-01-vacation-request/plan.md`
- Kolizje z zatwierdzonymi grafikami: `src/lib/services/approved-collisions.ts`
- Wzorzec funkcji i blokad: `supabase/migrations/20261129120000_schedule_versions.sql`
- Norma a nieobecności (D7): `context/foundation/work-time-rules.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza i trasa decyzji

#### Automated

- [x] 1.1 Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local` — 170ba42
- [x] 1.2 `npm test` przechodzi — 170ba42
- [x] 1.3 `npm run lint` i `npx astro check` przechodzą — 170ba42
- [x] 1.4 `npm run build` przechodzi — 170ba42
- [x] 1.5 `npm run smoke` przechodzi z nowymi krokami bazy i tras (lokalny stack i preview) — 170ba42

#### Manual

- [x] 1.6 Istniejące nieobecności w lokalnej bazie są bez zmian, a urlop wpisany przez planistę nadal da się edytować i usunąć w aplikacji — 170ba42

### Phase 2: Strona wniosku z wpływem na grafik

#### Automated

- [x] 2.1 `npm test` przechodzi — 518b4bd
- [x] 2.2 `npm run lint` i `npx astro check` przechodzą — 518b4bd
- [x] 2.3 `npm run build` przechodzi — 518b4bd
- [x] 2.4 `npm run smoke` przechodzi z krokami strony wniosku i wpływu — 518b4bd

#### Manual

- [x] 2.5 Strona czekającego wniosku pokazuje kolidujące zmiany szkicu i zatwierdzonego grafiku z obsadą po zdjęciu osoby, a linki prowadzą do właściwych grafików — 518b4bd
- [x] 2.6 Po akceptacji szkic ma krytyczne naruszenie, a pracownik widzi „Status: Zatwierdzona”; po odrzuceniu ostrzeżenie znika, a pracownik widzi „Status: Odrzucona” — 518b4bd
- [x] 2.7 Potwierdzenie decyzji da się obsłużyć z klawiatury, a strona czytelnie mieści się na wąskim ekranie — 518b4bd

### Phase 3: Dopisek na „Mój grafik”

#### Automated

- [x] 3.1 `npm test` przechodzi — 7a75f71
- [x] 3.2 `npm run lint` i `npx astro check` przechodzą — 7a75f71
- [x] 3.3 `npm run build` przechodzi — 7a75f71
- [x] 3.4 `npm run smoke` przechodzi z krokami dopisku — 7a75f71

#### Manual

- [x] 3.5 Na szerokości 360 px dopisek stoi przy właściwej zmianie i nie rozsuwa układu — 7a75f71
- [x] 3.6 Zatwierdzony grafik z zaakceptowanym urlopem wymienia kolidującą zmianę w osobnej sekcji, a tabela i zapisane wskazania są bez zmian — 7a75f71

### Phase 4: Dokumentacja i wdrożenie

#### Automated

- [x] 4.1 `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą — 4c8a030
- [x] 4.2 Pełny `npm run smoke` przechodzi na lokalnym stacku i preview — 4c8a030
- [x] 4.3 CI na PR jest zielone — 4c8a030

#### Manual

- [ ] 4.4 Czas CPU `/planner` i `/absences` zmierzony osobno przed wdrożeniem
- [x] 4.5 Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera — 27c761c
- [x] 4.6 Na produkcji pracownik składa wniosek, planista go rozstrzyga, pracownik widzi status; testowe dane usunięte — 27c761c
- [x] 4.7 Czas CPU zmienionych stron po wdrożeniu zapisany w `deploy-plan.md`, bez `exceededCpu` — 27c761c
