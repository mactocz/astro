# Naruszenie nie znika po cichu: plan implementacji

## Overview

Etap 2 z `context/foundation/test-plan.md` (ryzyka #2 i #3). Dodajemy testy, które padną, gdy naruszenie reguł czasu pracy przestanie blokować zatwierdzenie albo gdy nieudany lub obcięty odczyt zacznie wyglądać jak „nic nie ma”. Kod produktu i migracje zostają bez zmian.

## Current State Analysis

Reguły w `src/lib/services/rules.ts` są dobrze przetestowane, ale miejsce, w którym serwer składa z nich werdykt, nie ma testu. Handlerów tras nie importuje żaden plik `*.test.ts`. W badaniu siedem celowo zepsutych wersji kodu przeszło 2727 z 2727 testów, a trasa zatwierdzania bez nieobecności zatwierdziła zmianę w dniu zatwierdzonego urlopu.

Baza nie liczy reguł: `approve_schedule` porównuje dane i przyjmuje listę wskazań od aplikacji, więc przed krytycznym naruszeniem chroni wyłącznie trasa.

Vitest działa w workerd i bierze `src/**/*.test.ts` (`vitest.config.ts:17`). `astro:*` się w nim nie rozwiązuje, ale trasy użyte w tym etapie nie importują go w czasie działania. CI uruchamia `npm test`, więc nowe testy stają się bramką bez zmian w workflow.

## Desired End State

- Każda z 8 reguł `ViolationRule` ma scenariusz przechodzący przez trasę zatwierdzania: krytyczna kończy się odmową, ostrzeżenie żąda potwierdzenia. Nowa reguła bez scenariusza nie przechodzi kontroli typów.
- Błąd, obcięta odpowiedź albo brak licznika w odczytach zasilających zatwierdzenie, zapis propozycji generatora i zgłoszenie nieobecności kończy się błędem i brakiem zapisu.
- Przypadki z `work-time-rules.md` (D7, D8) i granica doby z art. 128 § 3 mają testy z wartościami z dokumentu.
- `test-plan.md` §6.1 i §6.2 mówią, jak dopisać kolejny taki test.

Weryfikacja: `npm test`, `npm run lint`, `npx astro check` oraz próby „czerwieni” z tabeli w każdej fazie.

### Key Discoveries:

- `src/pages/api/schedules/[id]/approve.ts:25-53` – jedyne złożenie danych do werdyktu; `absences` jest opcjonalne w `RuleInput` i `WorkloadInput`, więc jego brak nie łamie typów.
- `src/lib/shown-schedule.ts:21-41` – te same odczyty dla zatwierdzania i generatora.
- `src/lib/postgrest.ts:18-27` – `assertExactCount` wymaga licznika; brak licznika to błąd.
- Atrapa `fetch` pod prawdziwym `createClient` i wywołanie `POST` z `approve.ts` działają w Vitest (sprawdzone w badaniu, 4 z 4 testów).
- `src/lib/services/rules.ts:379` – granica okna doby; test „kolejnej grupy” (`rules.test.ts:578-589`) używa odstępu trzech dni i jej nie przypina.
- `getSchedule` (`src/lib/schedules.ts:158-167`) nie ma licznika dla osadzonych list; to otwarta luka H3.

## What We're NOT Doing

- Żadnych zmian w kodzie produktu: ani utwardzenia odczytów bez licznika (H3 zostaje otwarte), ani blokady akceptacji urlopu po stronie serwera (przyjęte, §7).
- Żadnych testów stron `.astro` i ich gałęzi „nie sprawdzono”, rozbudowy `scripts/failing-supabase-proxy.mjs`, nowych scenariuszy e2e ani smoke.
- Żadnych testów hooków i wysp React.
- Żadnych testów miesięcznej tabeli wymiaru dla 1/2 etatu: produkt nie liczy normy miesięcznej.
- Żadnych testów, które utrwalałyby luki H3 jako poprawne zachowanie.
- Żadnych testów RLS i macierzy dostępu (etap 3 planu testów).

## Implementation Approach

Najpierw tanie przypadki jednostkowe, potem jedna atrapa PostgREST i na niej testy tras. Atrapa podstawia tylko `fetch`, więc parsowanie `error` i `count` robi prawdziwy `supabase-js`. Oczekiwane werdykty pochodzą z `prd.md` (US-01), `work-time-rules.md` i zapisanych decyzji (tabela różnic w `research.md`), nigdy z wyniku kodu.

Jeśli nowy test jest czerwony na obecnym kodzie, implementacja się zatrzymuje i zgłasza rozbieżność. Nie zmieniamy wtedy ani kodu produktu, ani oczekiwanej wartości bez decyzji autora.

## Critical Implementation Details

- **Wstrzykiwany błąd to 500.** `postgrest-js` ponawia GET i HEAD przy 503, 520 i błędach sieci z narastającą przerwą, więc test z 503 przekroczy limit czasu.
- **Test odmowy nie może być zielony z przypadku.** Każda trasa ma kontrolę pozytywną (komplet odczytów daje zapis), a każdy test zepsutego odczytu sprawdza, że ten odczyt naprawdę poszedł. Atrapa nie odpowiada pustą listą na nieznaną ścieżkę.
- **Próbę czerwieni robimy edycją źródła**, a nie transformacją w konfiguracji: cache Vitest (`node_modules/.vitest-cache`) przechował w badaniu zmutowany moduł. Po przywróceniu linii `npm test` ma być zielone.

## Phase 1: Reguły na granicach i z dokumentów

### Overview

Przypadki z dokumentów i dwie granice, których dziś nie przypina żaden test.

### Changes Required:

#### 1. Przypadki silnika reguł

**File**: `src/lib/services/rules.test.ts`

**Intent**: Przypiąć decyzje i granice, których obecne testy nie rozróżniają. Nazwy testów wskazują źródło wartości (D7, D8, art. 128 § 3).

**Contract**:

- D8: 06:00–10:00 i 14:00–18:00 jednego dnia → jedno krytyczne `daily_rest` (`actual` 240, `limit` 660) i żadnego innego krytycznego.
- D8: 06:00–10:00 i 10:00–14:00 → jedno krytyczne `daily_rest` (`actual` 0), mimo że doba ma tylko 8 h pracy.
- Doba: dwie zmiany 12 h od 08:00 w kolejne dni (druga zaczyna się dokładnie 24 h po pierwszej) → dwa wskazania `daily_hours`.
- Odpoczynek tygodniowy: zmiana zagnieżdżona w dłuższej, przerwa po dłuższej o minutę za krótka, liczona od końca krótszej byłaby wystarczająca → `weekly_rest` jest.
- D7, cztery przypadki: urlop 03–05.11 w tygodniu od 02.11 daje normę 16 h (1/2 etatu: 8 h); urlop 10–13.11 w tygodniu od 10.11 ze świętem 11.11 daje 8 h (1/2 etatu: 4 h). Dla każdego: praca równa normie bez ostrzeżenia, o minutę więcej z ostrzeżeniem, a `summarizeWorkload` pokazuje tę samą normę.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z nowymi przypadkami
- Test doby czerwienieje po zamianie `<` na `<=` w `rules.ts:379`
- Test odpoczynku tygodniowego czerwienieje, gdy `earlier = next` w `restGaps` (`rules.ts:464`) jest bezwarunkowe
- `npm run lint` i `npx astro check` przechodzą
- `git diff --name-only -- src supabase scripts` wymienia tylko pliki testów

---

## Phase 2: Atrapa bazy i trasa zatwierdzania

### Overview

Wspólna atrapa PostgREST i testy `POST /api/schedules/[id]/approve`: werdykt dla każdej reguły, treść rekordu i zachowanie przy zepsutym odczycie.

### Changes Required:

#### 1. Atrapa PostgREST

**File**: `src/lib/testing/fake-supabase.ts`

**Intent**: Dać testom prawdziwego klienta `supabase-js`, którego `fetch` odpowiada podanymi wierszami, umie zepsuć wybrany odczyt i zapamiętuje żądania.

**Contract**:

- Wejście: wiersze według nazwy tabeli lub widoku (w nazwach kolumn bazy), odpowiedzi funkcji RPC, odpowiedzi na zapisy oraz opcjonalna usterka dla tabeli.
- Usterki: `error` (500 z treścią błędu PostgREST), `cut` (mniej wierszy niż mówi licznik, także przy pustej tabeli), `no_count` (brak `content-range`).
- Licznik w `content-range: 0-N/total` (pusta lista: `*/0`).
- Wyjście: klient oraz lista żądań (metoda, ścieżka, treść); zapisem jest każde żądanie inne niż GET i HEAD, w tym RPC.
- Filtry zapytań są ignorowane: test podaje wiersze, które mają być odpowiedzią.
- Nieznana tabela lub funkcja kończy test czytelnym błędem.

#### 2. Wspólne dane tras

**File**: `src/lib/testing/route-fixtures.ts`

**Intent**: Jedno miejsce na wiersze grafiku, zmian, osób, przypisań i nieobecności oraz na `basis` policzony prawdziwym `approvalBasis`, żeby testy zatwierdzania i generatora się nie rozjechały.

**Contract**: Tydzień od poniedziałku 02.11.2026 (bez święta); funkcja budująca z opisu scenariusza zestaw wierszy i treść żądania.

#### 3. Testy trasy zatwierdzania

**File**: `src/lib/route-tests/approve.test.ts`

**Intent**: Dowieść, że werdykt trasy zgadza się z US-01, rekord zatwierdzenia niesie to, co ocenił serwer, a zepsuty odczyt niczego nie zatwierdza. Testy leżą poza `src/pages/`.

**Contract**: Handler wywołany jako `POST({ request, locals: { supabase }, params })`.

Scenariusze są w `Record<ViolationRule, …>`, więc nowa reguła nie przejdzie kontroli typów bez scenariusza. Dla każdego test porównuje dokładny zbiór reguł w odpowiedzi.

| Reguła              | Scenariusz                                 | Oczekiwane                                        |
| ------------------- | ------------------------------------------ | ------------------------------------------------- |
| `daily_rest`        | 06:00–10:00 i 14:00–18:00 w poniedziałek   | 409 `critical_violations`                         |
| `daily_hours`       | jedna zmiana 08:00–20:00                   | 409 `critical_violations`                         |
| `weekly_hours`      | 7 dni po 7 h (razem z `weekly_rest`)       | 409 `critical_violations`                         |
| `weekly_rest`       | 7 dni po 6 h                               | 409 `critical_violations`                         |
| `absence`           | zmiana i zatwierdzony urlop w poniedziałek | 409 `critical_violations`                         |
| `weekly_norm`       | 6 dni po 8 h                               | 409 `confirmation_required`, po potwierdzeniu 200 |
| `understaffed`      | obsada 2, przypisana 1 osoba               | jak wyżej                                         |
| `absence_requested` | zmiana i wniosek o urlop w poniedziałek    | jak wyżej                                         |

Ponadto:

- Kontrola pozytywna: czysty szkic → 200 i jedno wywołanie `approve_schedule`.
- Krytyczne naruszenie z potwierdzonym kluczem nadal daje 409 i brak zapisu.
- Odrzucona nieobecność niczego nie zmienia → 200.
- Rekord: po potwierdzeniu treść RPC zawiera ostrzeżenie i jego klucz; urlop we wtorek bez zmiany tego dnia daje `normMinutes` 1920.
- Reguł nie da się policzyć (etat z licznikiem 0) → 503 `rules_unavailable`, brak zapisu.
- Nieaktualna strona (inny `basis` albo inne przypisania) → 409 `schedule_changed`, brak zapisu.
- Odczyty: `error` dla `schedules`, `shifts`, `employees`, `schedule_assignments`, `absences`; `cut` i `no_count` dla czterech ostatnich → 500 `failed`, brak zapisu. `schedules` nie ma licznika (H3), więc bez `cut`.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z testami trasy zatwierdzania
- Testy czerwienieją po usunięciu `absences` z `safeEvaluate` w `approve.ts:32`
- Testy czerwienieją po usunięciu `absences` z `summarizeWorkload` w `approve.ts:52`
- Testy czerwienieją, gdy filtr krytycznych w `approval.ts:59` pomija `absence`
- Testy czerwienieją, gdy filtr ostrzeżeń w `approval.ts:63` pomija `absence_requested`
- Testy czerwienieją po usunięciu `assertExactCount` w `assignments.ts:98` i, osobno, w `shifts.ts:57`
- `npm run lint` i `npx astro check` przechodzą
- `git diff --name-only -- src supabase scripts` wymienia tylko pliki testów i `src/lib/testing/`

---

## Phase 3: Pozostałe trasy i moduły odczytów

### Overview

Generator i zgłoszenie nieobecności pracownika zapisują na podstawie odczytów; `approvals.ts`, `schedules.ts` i `assignments.ts` zasilają werdykty stron, których trasy z fazy 2 nie dotykają.

### Changes Required:

#### 1. Trasa generatora

**File**: `src/lib/route-tests/generated.test.ts`

**Intent**: Dowieść, że propozycja nie zapisuje się po zepsutym odczycie ani z nieaktualnej strony, a usunięcie nie udaje, że „nie było czego usuwać”.

**Contract**:

- `POST`, kontrola pozytywna: 200 `{ added: 1 }`, zapis do `schedule_assignments` ze `source: "generated"`.
- `POST`, nieaktualny `basis` → 409 `schedule_changed`, brak zapisu.
- `POST`, ta sama macierz usterek co w zatwierdzaniu → 500, brak zapisu.
- `DELETE`: usunięto 0 wpisów, a odczyt statusu grafiku zawodzi → 500, nie 200 `{ removed: 0 }`.

#### 2. Trasa własnych nieobecności

**File**: `src/lib/route-tests/my-absences.test.ts`

**Intent**: Dowieść, że zgłoszenie nie zapisuje się, gdy nakładania albo powiązanego pracownika nie dało się sprawdzić.

**Contract**: `locals` z rolą `employee`; daty w 2090 r.

- Kontrola pozytywna: brak nakładania → 201 i jeden zapis.
- Nakładanie bez potwierdzenia → 409 `absence_overlaps`, brak zapisu.
- `error`, `cut`, `no_count` w odczycie `absences` → 500, brak zapisu.
- `error` w odczycie `employees` → 500 (nie 409 `not_linked`), brak zapisu.

#### 3. Moduły danych

**File**: `src/lib/approvals.test.ts`, `src/lib/schedules.test.ts`, `src/lib/assignments.test.ts`

**Intent**: Przypiąć, że błąd i niepełna odpowiedź rzucają wyjątek zamiast zwrócić `null` albo `[]`.

**Contract**:

- `getApproval`, `getApprovalShifts`: `error` → wyjątek; kopie `cut` lub `no_count` → wyjątek; brak rekordu → `null`.
- `getSchedule`, `listSchedules`, `listScheduleVersions`: `error` → wyjątek.
- `listAssignments`: 1000 wierszy z licznikiem 1000 → wyjątek; `countAssignments`: `error` → wyjątek.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z testami pozostałych tras i modułów
- Testy generatora czerwienieją po usunięciu warunku `readShownSchedule(...) === null` w `generated.ts:58`
- Testy własnych nieobecności czerwienieją, gdy błąd odczytu nakładania zamienia się w pustą listę
- Testy `approvals.ts` czerwienieją po usunięciu `assertExactCount` w `readSnapshot`
- `npm run lint` i `npx astro check` przechodzą
- `git diff --name-only -- src supabase scripts` wymienia tylko pliki testów i `src/lib/testing/`

---

## Phase 4: Cookbook i zamknięcie etapu

### Overview

Zapisać wzorce, żeby następny test powstał tak samo, i zamknąć etap w planie testów.

### Changes Required:

#### 1. Plan testów

**File**: `context/foundation/test-plan.md`

**Intent**: Wypełnić przepisy i odnotować, co etap pokrył, a co zostawił.

**Contract**:

- §6.1: skąd brać oczekiwaną wartość (dokument lub zapisana decyzja), para na granicy, gdzie leży plik.
- §6.2: test trasy z atrapą, trzy usterki, kontrola pozytywna, 500 zamiast 503, próba czerwieni.
- §6.6: notatka o etapie 2, w tym otwarte H3 i nieobjęte gałęzie stron.
- §3: status etapu 2 `complete`; §4: warstwa integracyjna Vitest z atrapą obok smoke.

#### 2. Zasady projektu

**File**: `CLAUDE.md`

**Intent**: Jedno zdanie w opisie `npm test` o testach tras.

**Contract**: Wskazuje `src/lib/route-tests/` i `src/lib/testing/fake-supabase.ts`. Reszta pliku bez przeformatowania.

### Success Criteria:

#### Automated Verification:

- `npm test`, `npm run lint` i `npx astro check` przechodzą
- `npx prettier --check context/foundation/test-plan.md` przechodzi

#### Manual Verification:

- Autor czyta §6.1, §6.2 i §6.6 i potwierdza, że da się po nich dopisać test
- CI na pull requeście jest zielone

---

## Testing Strategy

### Unit Tests:

- Granice reguł i przypadki D7, D8 (faza 1); moduły `approvals`, `schedules`, `assignments` (faza 3).

### Integration Tests:

- Handlery tras z prawdziwym `supabase-js` i atrapą `fetch` (fazy 2 i 3).
- Czego nie dowodzą: zachowania prawdziwego PostgREST i hostowanego `max_rows`, `PT412`, RLS ani tego, co widzi użytkownik.

### Manual Testing Steps:

1. Brak testów w przeglądarce: etap nie zmienia zachowania aplikacji.

## Performance Considerations

Testy nie sięgają sieci ani bazy. Przypadek 1000 wierszy buduje dane w pętli.

## Migration Notes

Brak migracji. Praca na branchu `testing-silent-violations` z pull requestem do `master`; niezatwierdzone dziś `test-plan.md`, `work-time-rules.md` i folder zmiany wchodzą z pierwszym commitem.

## References

- Badanie: `context/changes/testing-silent-violations/research.md`
- Strategia: `context/foundation/test-plan.md` §2–§3
- Reguły: `context/foundation/work-time-rules.md` (D7, D8); `context/foundation/prd.md` (US-01)
- Wzorzec atrapy i obcięcia: `src/lib/vacation-impact.test.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Reguły na granicach i z dokumentów

#### Automated

- [x] 1.1 `npm test` przechodzi z nowymi przypadkami — 758c5b2
- [x] 1.2 Test doby czerwienieje po zamianie `<` na `<=` w `rules.ts:379` — 758c5b2
- [x] 1.3 Test odpoczynku tygodniowego czerwienieje przy bezwarunkowym `earlier = next` w `restGaps` — 758c5b2
- [x] 1.4 `npm run lint` i `npx astro check` przechodzą — 758c5b2
- [x] 1.5 W `src`, `supabase` i `scripts` zmienione są tylko pliki testów — 758c5b2

### Phase 2: Atrapa bazy i trasa zatwierdzania

#### Automated

- [x] 2.1 `npm test` przechodzi z testami trasy zatwierdzania — c043855
- [x] 2.2 Testy czerwienieją po usunięciu `absences` z `safeEvaluate` — c043855
- [x] 2.3 Testy czerwienieją po usunięciu `absences` z `summarizeWorkload` — c043855
- [x] 2.4 Testy czerwienieją, gdy filtr krytycznych pomija `absence` — c043855
- [x] 2.5 Testy czerwienieją, gdy filtr ostrzeżeń pomija `absence_requested` — c043855
- [x] 2.6 Testy czerwienieją po usunięciu `assertExactCount` w `assignments.ts` i `shifts.ts` — c043855
- [x] 2.7 `npm run lint` i `npx astro check` przechodzą — c043855
- [x] 2.8 W `src`, `supabase` i `scripts` zmienione są tylko testy i `src/lib/testing/` — c043855

### Phase 3: Pozostałe trasy i moduły odczytów

#### Automated

- [x] 3.1 `npm test` przechodzi z testami pozostałych tras i modułów — 7609fd1
- [x] 3.2 Testy generatora czerwienieją po usunięciu sprawdzenia `readShownSchedule` — 7609fd1
- [x] 3.3 Testy własnych nieobecności czerwienieją, gdy błąd odczytu zamienia się w pustą listę — 7609fd1
- [x] 3.4 Testy `approvals.ts` czerwienieją po usunięciu `assertExactCount` — 7609fd1
- [x] 3.5 `npm run lint` i `npx astro check` przechodzą — 7609fd1
- [x] 3.6 W `src`, `supabase` i `scripts` zmienione są tylko testy i `src/lib/testing/` — 7609fd1

### Phase 4: Cookbook i zamknięcie etapu

#### Automated

- [x] 4.1 `npm test`, `npm run lint` i `npx astro check` przechodzą — 0a34351
- [x] 4.2 `npx prettier --check context/foundation/test-plan.md` przechodzi — 0a34351

#### Manual

- [x] 4.3 Autor potwierdza, że po §6.1, §6.2 i §6.6 da się dopisać test — 0a34351
- [x] 4.4 CI na pull requeście jest zielone — 0a34351
