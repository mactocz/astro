# Vacation request Implementation Plan

## Overview

Wycinek S-14 z roadmapy (FR-006, FR-014): pracownik z kontem składa wniosek o urlop, widzi go ze statusem „Wnioskowana” i może go wycofać. Planista widzi w aplikacji, ile wniosków czeka na decyzję, i je przegląda. Nierozstrzygnięty wniosek jest w grafiku ostrzeżeniem (to już działa). Akceptacja i odrzucenie to S-15.

**Wniosek urlopowy** znaczy w całym planie dokładnie jedno: wiersz `absences` z `type = vacation` i `status = requested`. Ta sama definicja obowiązuje w bazie, w liczniku, w widoku wniosków i w usuwaniu. Wiersz `requested` innego rodzaju (dziś tylko z klucza service-role w smoke) nie jest wnioskiem.

## Current State Analysis

- Tabela `absences` zna statusy `requested`, `approved`, `rejected`, domyślnie `approved` (`supabase/migrations/20261126204500_absences.sql:19-33`). Żadna sesja nie ma grantu na `status` (`:61-62`).
- Pracownik może wstawić tylko `sick_leave` albo `other` ze statusem `approved` i początkiem od dziś (`supabase/migrations/20261130120000_employee_absences.sql:32-41`). Usunąć może własne zgłoszenie od dziś, bez względu na status (`:44-51`).
- Limit 10 liczy razem wszystkie zgłoszenia pracownika, które trwają lub są przyszłe (`:62-91`).
- Planista może dziś zmienić każdy wiersz. Zmiana rodzaju lub dat ustawia `reported_by = planner` (`:96-115`), więc wniosek po poprawce zostałby „Wnioskowana”, a pracownik nie mógłby go wycofać.
- Reguły już obsługują `requested`: ostrzeżenie `absence_requested`, znacznik „(niezatwierdzona)”, brak obniżenia normy (`src/lib/services/absence.ts:82-89`, `:263-284`), poziom w generatorze i potwierdzenie przy zatwierdzaniu.
- `/my-absences`, `/api/my-absences` i formularz z S-13 znają dwa rodzaje (`src/lib/services/own-absence.ts:29-32`); karty już pokazują status słownie, a nakładanie liczy także `requested` (`:100-112`).
- Planista nie ma żadnego sygnału o wnioskach. `/planner` niczego nie czyta (`src/pages/planner/index.astro:35-43`), a po zalogowaniu planista ląduje na `/`.
- Aplikacja nie wysyła własnych e-maili (tylko zaproszenie i reset hasła przez Supabase Auth).
- Smoke zakłada, że pracownik nie zapisuje urlopu (`scripts/smoke.mjs:1651-1665`, `:8151-8155`, `:8554-8559`), i dokładnie sprawdza listę rodzajów, podpowiedzi i karty `/my-absences` (`:8349`, `:8459-8486`).

## Desired End State

- Pracownik na `/my-absences` wybiera „Urlop (wniosek)”, podaje dni od dziś i składa wniosek. Widzi kartę „Urlop”, „Status: Wnioskowana”, „Zgłoszona przez Ciebie” z przyciskiem „Usuń”, dopóki pierwszy dzień nie minął.
- Wniosek w szkicu grafiku jest ostrzeżeniem i nie obniża normy.
- Planista widzi „Nierozpatrzone wnioski urlopowe: N” na karcie „Nieobecności” w panelu i na liście nieobecności, z linkiem do widoku samych wniosków, także z minionymi dniami.
- Strona wniosku nie ma formularza: planista może go tylko usunąć. Próbę zmiany rodzaju lub dat odrzuca baza (409).
- Wnioski mają własny limit 10 trwających lub przyszłych, niezależny od limitu zgłoszeń L4 i innych.
- Wszystkie ograniczenia pracownika trzymają także przy wywołaniach PostgREST z pominięciem aplikacji.

Weryfikacja: `npm test`, `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke` na lokalnym stacku oraz przejście obu ról w przeglądarce.

### Key Discoveries:

- Status musi nadać baza: grant na `status` objąłby też planistę i złamałby asercje o 42501 (`scripts/smoke.mjs:8166-8171`, `:11496-11502`).
- Wyzwalacz `BEFORE INSERT` działa przed `with check`, więc polityka widzi już `requested`.
- `PTxyz` w bazie daje w PostgREST status HTTP `xyz`; wzorzec odmowy jest w `absences_limit_employee_reports` i w mapowaniu `createAbsence` (`src/lib/absences.ts:176-187`).
- Dokładny licznik bez wierszy: `select(..., { count: "exact", head: true })`, jak `countAssignments` w `src/lib/assignments.ts:109-121`.
- Wzorzec „nie udało się sprawdzić” zamiast cichego zera jest w `src/pages/absences/index.astro:52-77`.
- Istniejące kroki smoke nie edytują żadnego wiersza `requested`; strona edycji sprawdzana dla `requested` to wiersz `sick_leave` (`scripts/smoke.mjs:3512-3515`, `:4085`), który nie jest wnioskiem.

## What We're NOT Doing

- Akceptacji i odrzucenia wniosku (S-15). Żadna sesja nie zapisuje kolumny `status`.
- E-maili ani innych powiadomień poza licznikiem; licznika w nagłówku; zmiany strony po zalogowaniu.
- Zapisywania, czy planista widział wniosek.
- Linków o kolizji z zatwierdzonym grafikiem dla wniosków (wpływ na grafik pokaże S-15).
- Komentarza ani uzasadnienia wniosku.
- Edycji wniosku przez pracownika ani przez planistę.
- Blokowania nakładających się i podwójnych wniosków (jak przy zgłoszeniach: ostrzeżenie i potwierdzenie).
- Limitu długości ani daty końca wniosku.
- Zmian w silniku reguł, generatorze, podstawie zatwierdzenia, `AbsenceOption` i `access.ts`.
- Testów komponentów React.

## Implementation Approach

Od środka na zewnątrz, jak w S-13: najpierw baza z dowodem izolacji na tokenach, potem ścieżka pracownika, potem strona planisty, na końcu dokumentacja i wdrożenie. Ten sam formularz, ta sama trasa i ta sama tabela niosą wniosek; nowe są tylko prawa w bazie, licznik i widok wniosków. Status `requested` nadaje wyzwalacz, więc żaden klient go nie wysyła.

## Critical Implementation Details

- **Kolejność wdrożenia**: `npx supabase db push` przed `npx wrangler deploy`. Między nimi pracownik może złożyć wniosek tylko z pominięciem aplikacji, co jest nieszkodliwe.
- **Środowisko lokalne**: worktree nie ma `node_modules` (`npm ci`) ani `.dev.vars`. `.dev.vars` powstaje z `npx supabase status -o env`, nigdy z wartości hostowanych z głównego checkoutu. Lokalny stack jest wspólny dla checkoutów i ma być uruchamiany z głównego katalogu. Migrację nakłada `npx supabase migration up --local`; `db reset` tylko po zgodzie autora.
- **Smoke: kolejność i daty**: nowe kroki pracownika idą po `versionEmployeePageSteps`, w tej samej parze sesji, bez nowych logowań; daty są dalekie (wcześniejsze fikstury zatwierdzają z `absences: []`, więc wiersz blisko dziś daje `PT412`); każdy blok zostawia wiersz pracownika tylko z wpisem planisty.
- **Smoke: licznik**: w bazie żyją do końcowego sprzątania wnioski z fikstur reguł (`req`, `mixReq`), a lokalnie także dane autora, więc asercje porównują liczbę z odczytem kluczem service-role, nie ze stałą.

## Phase 1: Baza i model

### Overview

Pracownik dostaje w bazie prawo do wniosku o urlop, a wniosek pozostaje taki, jaki został złożony. Aplikacja dostaje jedną definicję wniosku.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261201120000_vacation_requests.sql` (nowy)

**Intent**: Otworzyć pracownikowi dokładnie ten zapis, osobno go ograniczyć i nie pozwolić planiście zmienić wniosku przed decyzją.

**Contract**:

- Wyzwalacz `BEFORE INSERT` `absences_mark_vacation_requested`: dla sesji z rolą `employee` i `type = vacation` ustawia `status = 'requested'`. Wpis planisty i klucza service-role bez zmian.
- Polityka `employee can insert own absences` zastąpiona: dotychczasowe warunki (własny wiersz, `reported_by = 'employee'`, początek od dziś w Europe/Warsaw) oraz para (`type in ('sick_leave','other')` i `status = 'approved'`) albo (`type = 'vacation'` i `status = 'requested'`).
- Polityka `employee can delete own absences` zastąpiona: dotychczasowe warunki i `(type <> 'vacation' or status = 'requested')`, więc urlop po decyzji (S-15) nie jest usuwalny.
- Funkcja `absences_limit_employee_reports` zastąpiona: grupę wybiera `new.type`, nie `new.status` (wyzwalacz limitu działa przed nadaniem statusu, bo kolejność wyzwalaczy jest alfabetyczna). Dla urlopu liczy tylko wnioski (`type = 'vacation'` i `status = 'requested'`), więc decyzja zwalnia miejsce; dla pozostałych rodzajów wiersze `type <> 'vacation'` bez względu na status, jak dotąd. Nadal `reported_by = 'employee'`, `end_date` od dziś, próg 10, `PT429`, blokada doradcza.
- Nowy wyzwalacz `BEFORE UPDATE` `absences_keep_pending_requests`: gdy sesja planisty zmienia `type`, `start_date` lub `end_date` wiersza, który był wnioskiem, odmowa `errcode 'PT409'` z komunikatem nazywającym tabelę `absences`. Zapis bez zmiany tych pól, usunięcie i zmiana samego statusu (S-15) przechodzą.
- Funkcje wyzwalaczy: `security invoker`, `set search_path = ''`. Bez nowych kolumn i grantów. Komentarz w stylu istniejących migracji.

#### 2. Predykat wniosku i komentarze typów

**File**: `src/lib/services/absence.ts`, `src/types.ts`, `src/lib/absences.ts`

**Intent**: Jedna czysta funkcja z definicją wniosku i komentarze, które przestają mówić, że sesja tworzy wyłącznie `approved`.

**Contract**: `isPendingVacationRequest({ type, status }): boolean`, prawda tylko dla `vacation` + `requested`. Komentarze przy `Absence.status`, nagłówku modułu danych i `createAbsence` mówią, że urlop pracownika wraca jako `requested`.

#### 3. Testy jednostkowe

**File**: `src/lib/services/absence.test.ts`

**Intent**: Przypiąć definicję.

**Contract**: Wszystkie połączenia rodzaju i statusu; tylko jedno daje prawdę.

#### 4. Smoke bazy

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić przez PostgREST nowe prawo i jego granice, z odmowami asertowanymi po przyczynie (status, `code`, komunikat z nazwą tabeli).

**Contract**:

- Pracownik wstawia urlop bez `status`: wiersz `requested`, `reported_by = employee`. Krok „of a vacation” (`:8151-8155`) znika z listy odmów, a udany przypadek dostaje osobny blok, który od razu usuwa swój wiersz, bo dalej stoją dokładne odczyty i sprzątanie zgłoszeń (`:8217-8235`).
- Pomocniki `asReport` i `storedReport` (`:8010-8011`) dostają wariant dla wniosku (`status = requested`); fikstury wniosków z klucza service-role podają `status` jawnie, bo wyzwalacz ich nie obejmuje.
- Odmowy: urlop z początkiem wczoraj, dla cudzego `employee_id`; próba zapisu `status` nadal 42501; `update` pracownika nie zmienia żadnego wiersza.
- `notPlannerAbsenceSteps` (`:1651-1665`): dla konta pracownika ciało, które polityka nadal odrzuca (początek w przeszłości); konto bez roli bez zmian.
- Usuwanie: własny wniosek od dziś przechodzi; wniosek zaczęty wczoraj i urlop `approved` z `reported_by = employee` (oba wstawione kluczem service-role) zostają.
- Limit: jedenasty wniosek to 429 / `PT429`, także we wstawce wielu wierszy; przy 10 wnioskach L4 przechodzi, przy 10 zgłoszeniach wniosek przechodzi; urlop po decyzji (wstawiony kluczem service-role z `status = approved` i `reported_by = employee`) nie zajmuje miejsca.
- Planista: zmiana rodzaju lub dat wniosku to 409 / `PT409` i wiersz bez zmian; zapis bez zmiany przechodzi i zostawia `reported_by`; usunięcie przechodzi; własny wpis urlopu planisty jest `approved`.

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local`
- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z nowymi krokami bazy (lokalny stack i preview)

#### Manual Verification:

- Istniejące nieobecności w lokalnej bazie są bez zmian, a strony planisty działają jak przed migracją

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie. Checkboxy są tylko w sekcji `## Progress`.

---

## Phase 2: Wniosek pracownika

### Overview

Strona „Moje nieobecności” przyjmuje wniosek o urlop w tym samym formularzu i pokazuje go ze statusem.

### Changes Required:

#### 1. Reguły zgłoszenia

**File**: `src/lib/services/own-absence.ts`, `src/lib/services/own-absence.test.ts`, `src/types.ts`

**Intent**: Dopuścić urlop jako trzeci rodzaj i dopasować usuwalność do polityki bazy.

**Contract**:

- `OWN_ABSENCE_TYPES`: `sick_leave`, `other`, na końcu `vacation` z etykietą „Urlop (wniosek)”. `OwnAbsenceType` obejmuje trzy rodzaje.
- Błąd pola `type`: „Wybierz rodzaj: zwolnienie lekarskie (L4), inną nieobecność albo urlop (wniosek).”
- `canRemoveOwnAbsence` przyjmuje `reportedBy`, `startDate`, `type`, `status`: `employee`, początek od dziś i, dla urlopu, tylko wniosek.
- Reguła nakładania i daty (początek od `today`) bez zmian.
- Testy: urlop przyjęty, usuwalność dla każdego połączenia rodzaju i statusu, granica „dziś” i „wczoraj”.

#### 2. Trasa

**File**: `src/pages/api/my-absences/index.ts`

**Intent**: Ta sama trasa niesie wniosek; status nigdy nie pochodzi z ciała żądania.

**Contract**: Bez nowych pól i kodów. `POST` z `vacation` daje 201 `{ absence }` ze statusem `requested`; 409 `absence_overlaps` i 429 `report_limit` działają jak dotąd (limit w grupie rodzaju). Zmienia się komentarz nagłówkowy.

#### 3. Formularz, karta i usuwanie

**File**: `src/components/absences/OwnAbsenceForm.tsx`, `src/components/hooks/useOwnAbsenceForm.ts`, `src/components/absences/RemoveOwnAbsenceButton.tsx`, `src/pages/my-absences.astro`

**Intent**: Teksty mają mówić wprost, czy coś działa od razu, czy czeka na decyzję.

**Contract**:

- Nagłówek sekcji: „Zgłoś nieobecność lub wniosek o urlop”.
- Podpowiedź rodzaju, gdy nie wybrano urlopu: „Zwolnienie lekarskie (L4) i inna nieobecność działają od razu. Urlop to wniosek, który czeka na decyzję planisty.”
- Po wyborze urlopu: podpowiedź „Wniosek o urlop czeka na decyzję planisty. Do tego czasu ma status „Wnioskowana”.”, przycisk „Złóż wniosek o urlop”, przy nakładaniu pytanie „Masz już nieobecność w tych dniach. Czy na pewno chcesz złożyć wniosek?” i przycisk „Złóż mimo to”. Dla pozostałych rodzajów teksty bez zmian.
- 429 przy urlopie: „Masz już 10 wniosków o urlop trwających lub przyszłych, więcej nie można dodać. Usuń któryś z nich albo skontaktuj się z planistą.”
- Karta wniosku bez zmian układu; przycisk „Usuń” według `canRemoveOwnAbsence`; pytanie potwierdzające dla wniosku „Usunąć wniosek: …?”.
- Podpowiedź o datach bez zmian.

#### 4. Smoke trasy i strony

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć nowy rodzaj od żądania po HTML, na istniejącej sesji pracownika.

**Contract**: Lista opcji `["", "sick_leave", "other", "vacation"]`, nowy nagłówek, podpowiedź i tekst błędu rodzaju; `POST` urlopu 201 z `requested` zamiast 422 (`:8554-8559`); `isMyApiAbsence` dopuszcza `requested` dla urlopu; 409 z listą i potwierdzenie dla wniosku; 429 dla wniosków przy działającym L4; karta z „Status: Wnioskowana” i „Usuń”; `DELETE` własnego wniosku 200; 409 `not_removable` dla zaczętego.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami wniosku pracownika

#### Manual Verification:

- Na szerokości 360 px pracownik składa wniosek, widzi „Status: Wnioskowana”, dostaje ostrzeżenie przy nakładaniu i usuwa wniosek
- W szkicu grafiku zmiana w dniu wniosku daje ostrzeżenie i znacznik „(niezatwierdzona)”, a norma tej osoby się nie zmienia

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Planista

### Overview

Planista widzi, że są nierozpatrzone wnioski, przegląda je i może je tylko usunąć.

### Changes Required:

#### 1. Odczyty i odmowa zapisu

**File**: `src/lib/absences.ts`, `src/lib/absences.test.ts`

**Intent**: Policzyć i wylistować wnioski w module, który zna tabelę, i rozpoznać odmowę edycji.

**Contract**:

- `countPendingRequests(supabase): Promise<number>`: dokładny licznik bez wierszy, `type = vacation` i `status = requested`, bez filtra dat; rzuca przy błędzie i przy braku licznika.
- `listAbsencesPage` przyjmuje `pendingRequestsOnly` (te same dwa warunki; porządek i limit bez zmian).
- `updateAbsence` zwraca `request_pending` dla `PT409`.

#### 2. Licznik i widok wniosków

**File**: `src/pages/planner/index.astro`, `src/pages/absences/index.astro`

**Intent**: Powiadomienie z FR-006 w aplikacji; brak odczytu nie może wyglądać jak brak wniosków.

**Contract**:

- Obie strony czytają `countPendingRequests`. Błąd idzie do logu, a strona pokazuje „Nie udało się sprawdzić wniosków urlopowych.”.
- N > 0: „Nierozpatrzone wnioski urlopowe: N” wewnątrz karty „Nieobecności” (jeden link, `href` bez zmian); N = 0: nic nie dochodzi.
- `/absences`: ten sam tekst w elemencie `data-absence-requests-note` z linkiem „Pokaż wnioski” do `/absences?requests=1`, w widoku domyślnym i `?all=1`, także gdy lista widoku jest pusta; nie na `?requests=1`. Element i link nie mają atrybutów `data-absence-view-note` ani `data-absence-view-link` (smoke porównuje te listy dokładnie, `scripts/smoke.mjs:3786`, `:3792`, `:4063`).
- `/absences?requests=1` nie uruchamia sprawdzania kolizji: żadnego odczytu grafików i żadnej uwagi o niesprawdzonych kolizjach.
- Opis na karcie „Nieobecności” w `/planner`: „Urlopy, zwolnienia lekarskie (L4), inne nieobecności i wnioski o urlop osób z zespołu. Wpisy poprawiaj i usuwaj, wnioski przeglądaj.”
- `/absences?requests=1`: wszystkie wnioski, także z minionymi dniami, ta sama tabela i karty, limit 500 z uwagą o obcięciu; uwaga widoku „Pokazano nierozpatrzone wnioski urlopowe, także z minionymi dniami.”, link „Wróć do listy nieobecności”, pusty tekst „Nie ma nierozpatrzonych wniosków urlopowych.”. `requests=1` ma pierwszeństwo przed `all=1`; inne wartości to widok domyślny.
- Link wiersza wniosku to „Podgląd” (`aria-label` „Podgląd: <osoba>, <rodzaj>, <zakres dat>”, z tym samym zakresem bez liczby dni co przy „Edytuj”); pozostałe wiersze bez zmian.
- `/planner` dostaje `Cache-Control: no-store`.

#### 3. Strona wniosku

**File**: `src/pages/absences/[id].astro`, `src/components/absences/DeleteAbsenceButton.tsx`, `src/pages/api/absences/[id].ts`, `src/components/hooks/useAbsenceForm.ts`

**Intent**: Wniosek jest tylko do odczytu i usunięcia, a nieaktualna strona albo wywołanie API dostaje jasną odmowę.

**Contract**:

- Dla wniosku: tytuł i `h1` „Wniosek o urlop”, bez wyspy `AbsenceForm`; osoba (bez adresu e-mail), rodzaj, dni z liczbą, dokładnie jeden `data-absence-status` „Status: Wnioskowana”, oznaczenie źródła bez uwagi o przejęciu.
- Uwaga: „Wniosku nie można edytować. Akceptacji i odrzucenia jeszcze nie ma: aby przyznać urlop, najpierw dodaj nieobecność przyciskiem „Dodaj nieobecność” na liście, a potem usuń ten wniosek.”
- Usuwanie: „Usunięty wniosek znika także z listy pracownika.”, przycisk „Usuń wniosek”, pytanie „Usunąć wniosek: …?”.
- Pozostałe nieobecności wyglądają jak dotąd.
- `PUT /api/absences/[id]` odpowiada 409 `{ error: "request_pending" }`; hook pokazuje „To jest nierozpatrzony wniosek o urlop i nie można go edytować. Odśwież stronę.”

#### 4. Smoke planisty

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć licznik, widok i stronę wniosku.

**Contract**: Liczba na `/planner` i `/absences` równa odczytowi kluczem service-role; `?requests=1` zawiera wnioski (także z minionymi dniami, wstawiony kluczem service-role i zaraz usunięty), nie zawiera wiersza `requested` innego rodzaju ani odrzuconego; strona wniosku bez pól formularza, z jedną linią statusu i przyciskiem usuwania; `PUT` 409 `request_pending`; po `DELETE` licznik maleje i pracownik nie widzi karty. Istniejący krok `/planner` (`:3958-3965`) przechodzi bez zmian.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami licznika, widoku i strony wniosku

#### Manual Verification:

- Planista widzi liczbę na panelu i liście, otwiera widok wniosków i stronę wniosku bez formularza
- Po usunięciu wniosku licznik maleje, a pracownik nie widzi już karty

**Implementation Note**: Po fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Dokumentacja i wdrożenie

### Overview

Zapisać nowe zasady i wydać zmianę na produkcję.

### Changes Required:

#### 1. Dokumentacja

**File**: `CLAUDE.md`, `AGENTS.md`, `README.md`, `context/foundation/roadmap.md`

**Intent**: Poprawić zdania, które przestają być prawdą (urlopu się nie zgłasza, `requested` pochodzi tylko z klucza service-role), i opisać wniosek.

**Contract**:

- `CLAUDE.md`: akapity o nieobecnościach i zgłoszeniach pracownika (definicja wniosku, wyzwalacze, polityki, osobny limit, blokada edycji, licznik i widok) oraz opis `npm run smoke`.
- `AGENTS.md`: zdanie, że wiersze `requested` i `rejected` pochodzą z klucza service-role do S-14 i S-15 (`:22`).
- `README.md`: wiersze tras `/planner`, `/absences`, `/absences/[id]`, `/my-absences`, `/api/absences/[id]`, `/api/my-absences`, opis nieobecności i smoke, w tym zdania „the leave requests and their decisions come with later changes” (`:117`) i „leave requests are not there yet” (`:231`).
- `roadmap.md`: przy S-14 rozstrzygnięcie niewiadomej („2026-12-01: licznik w aplikacji, bez e-maila”) i usunięta blokada nadawcy poczty.

#### 2. Wdrożenie

**File**: `context/deployment/deploy-plan.md`

**Intent**: Migracja przed kodem, sprawdzenie obu ról na produkcji i zapis wyniku.

**Contract**: `npx supabase db push`, potem `npx wrangler deploy` (po potwierdzeniu autora, bo to działania na produkcji); `wrangler tail` z czasem CPU `/planner`, `/absences` i `/my-absences`; testowe wnioski usunięte; wynik dopisany do dokumentu.

### Success Criteria:

#### Automated Verification:

- `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą
- Pełny `npm run smoke` przechodzi na lokalnym stacku i preview
- CI na PR jest zielone

#### Manual Verification:

- Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera
- Na produkcji pracownik składa i usuwa wniosek, a planista widzi go w liczniku
- Czas CPU zmienionych stron mieści się w limicie i jest zapisany w `deploy-plan.md`

---

## Testing Strategy

### Unit Tests:

- Definicja wniosku (`absence.test.ts`).
- Reguły zgłoszenia (`own-absence.test.ts`): trzeci rodzaj, usuwalność według rodzaju i statusu.
- Moduł danych (`absences.test.ts`): licznik (w tym brak licznika), filtr wniosków, `request_pending`.

### Integration Tests:

- Smoke przez PostgREST (planista, pracownik, konto bez roli, anonim): główny dowód izolacji.
- Smoke trasy i HTML obu ról.

### Manual Testing Steps:

1. Pracownik na telefonie: wniosek od dziś, próba daty wczorajszej, nakładanie z L4, usunięcie.
2. Planista: liczba na panelu, widok wniosków, strona wniosku, usunięcie.
3. Szkic grafiku: ostrzeżenie za wniosek, potwierdzenie przy zatwierdzaniu.
4. Planista ze szkicem otwartym przed złożeniem wniosku klika „Zatwierdź”: prośba o odświeżenie (409 `schedule_changed`).

## Performance Considerations

`/planner` dostaje pierwszy odczyt z bazy (jeden licznik bez wierszy), `/absences` jeden dodatkowy: przy 15 sprawdzanych grafikach to około 35 z 50 podzapytań planu Workers Free. Ostatni pomiar po S-13 to p99 55 ms CPU bez `exceededCpu` (`context/deployment/deploy-plan.md`), więc po wdrożeniu czas jest mierzony ponownie.

## Migration Notes

Migracja nie zmienia danych: nie ma nowych kolumn, a istniejące wiersze zostają. Wycofanie: wdrożyć poprzedniego Workera; aby zamknąć składanie wniosków także z pominięciem aplikacji, nowa migracja przywraca poprzednią politykę `insert`. Złożone już wnioski zostają i planista może je usunąć.

## References

- Roadmapa: `context/foundation/roadmap.md` (S-14), PRD FR-006, FR-014, US-01
- Zgłoszenia pracownika: `context/archive/2026-11-30-employee-absence-report/plan.md`
- Model nieobecności: `context/archive/2026-11-26-absence-entry/plan.md`
- Norma a wnioski (D7): `context/foundation/work-time-rules.md`
- Wzorzec polityk i wyzwalaczy: `supabase/migrations/20261130120000_employee_absences.sql`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza i model

#### Automated

- [x] 1.1 Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local` — 131d444
- [x] 1.2 `npm test` przechodzi — 131d444
- [x] 1.3 `npm run lint` i `npx astro check` przechodzą — 131d444
- [x] 1.4 `npm run build` przechodzi — 131d444
- [x] 1.5 `npm run smoke` przechodzi z nowymi krokami bazy (lokalny stack i preview) — 131d444

#### Manual

- [x] 1.6 Istniejące nieobecności w lokalnej bazie są bez zmian, a strony planisty działają jak przed migracją — 131d444

### Phase 2: Wniosek pracownika

#### Automated

- [x] 2.1 `npm test` przechodzi — 944c530
- [x] 2.2 `npm run lint` i `npx astro check` przechodzą — 944c530
- [x] 2.3 `npm run build` przechodzi — 944c530
- [x] 2.4 `npm run smoke` przechodzi z krokami wniosku pracownika — 944c530

#### Manual

- [x] 2.5 Na szerokości 360 px pracownik składa wniosek, widzi „Status: Wnioskowana”, dostaje ostrzeżenie przy nakładaniu i usuwa wniosek — 944c530
- [x] 2.6 W szkicu grafiku zmiana w dniu wniosku daje ostrzeżenie i znacznik „(niezatwierdzona)”, a norma tej osoby się nie zmienia — 944c530

### Phase 3: Planista

#### Automated

- [x] 3.1 `npm test` przechodzi — 0b19754
- [x] 3.2 `npm run lint` i `npx astro check` przechodzą — 0b19754
- [x] 3.3 `npm run build` przechodzi — 0b19754
- [x] 3.4 `npm run smoke` przechodzi z krokami licznika, widoku i strony wniosku — 0b19754

#### Manual

- [x] 3.5 Planista widzi liczbę na panelu i liście, otwiera widok wniosków i stronę wniosku bez formularza — 0b19754
- [x] 3.6 Po usunięciu wniosku licznik maleje, a pracownik nie widzi już karty — 0b19754

### Phase 4: Dokumentacja i wdrożenie

#### Automated

- [x] 4.1 `npm test`, `npm run lint`, `npx astro check` i `npm run build` przechodzą — 6bfd369
- [x] 4.2 Pełny `npm run smoke` przechodzi na lokalnym stacku i preview — 6bfd369
- [x] 4.3 CI na PR jest zielone — 6bfd369

#### Manual

- [x] 4.4 Migracja zastosowana na hostowanym projekcie przed wdrożeniem Workera — 9c336be
- [x] 4.5 Na produkcji pracownik składa i usuwa wniosek, a planista widzi go w liczniku — 9c336be
- [x] 4.6 Czas CPU zmienionych stron mieści się w limicie i jest zapisany w `deploy-plan.md` — 9c336be
