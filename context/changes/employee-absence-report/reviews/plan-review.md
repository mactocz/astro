<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Employee absence report (S-13)

- **Plan**: context/changes/employee-absence-report/plan.md
- **Mode**: Deep
- **Date**: 2026-11-30
- **Verdict**: REVISE → SOUND (po poprawkach z triage)
- **Findings**: 1 critical, 1 warning, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | WARNING |
| Blind Spots | FAIL |
| Plan Completeness | PASS |

## Grounding

15/15 ścieżek z planu istnieje, 9/9 symboli znalezionych, brief↔plan zgodne, Progress↔fazy 28/28. `service_role` ma EXECUTE na `current_app_role()` i `is_planner()` (zapytanie katalogowe na lokalnej bazie), więc domyślna wartość `reported_by` nie zablokuje wstawek z klucza serwisowego. `docs/reference/contract-surfaces.md` i `context/foundation/lessons.md` nie istnieją. Plan i przegląd pochodzą z tej samej sesji; kod i `smoke.mjs` sprawdził dodatkowo osobny agent tylko do odczytu. Testów ani smoke nie uruchamiano.

## Findings

### F1 — Smoke z planu rozbije istniejące kroki

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Fazy 1, 2 i 4 — punkty „Smoke”
- **Detail**:
  - `scripts/smoke.mjs:6819-6833` oczekuje, że pracownik czyta z `absences` pustą listę; po dodaniu polityki zobaczy wiersz planisty z 2090 r. Plan wymienia tylko `:1598-1649`.
  - Fikstury S-11 i S-12 zatwierdzają przez RPC z `absences: []` (`:6672`), a `approve_schedule` porównuje to z żywymi nieobecnościami składu w `[start, start+7]`. Plan każe liczyć daty „od dnia uruchomienia”, więc wpis blisko dziś na `ownEmployeeId` da PT412.
  - Asercje na dokładny zbiór (`plannerReadsAbsences`, `absenceScope`) obejmują tego pracownika; resztki testu limitu dadzą PT429 w kolejnych krokach.
  - Fikstura Fazy 4 na tym pracowniku zobaczyłaby zmiany z zatwierdzonych grafików S-11 i S-12.
  - `409 not_linked` da się sprawdzić tylko przed powiązaniem konta (sesja `:8034-8117`); 503 i 500 nie da się wywołać, a plan obiecuje „wszystkie odpowiedzi z kontraktu”.
- **Fix**: Dopisać zasady smoke: nowe kroki z wpisami pracownika po `versionEmployeePageSteps` (`:10781-10787`); daty dalekie (np. 2091) poza przypadkami „dziś” i „wczoraj”, sprzątanymi od razu kluczem service-role; sprzątanie po limicie; zmiana kroku `:6819-6833`; własny pracownik dla Fazy 4 (budowa, zatwierdzenie, dopiero potem nieobecność); `not_linked` w `:8034-8117`; bez 503 i 500.
- **Decision**: FIXED (Fix in plan)

### F2 — Faza 4: zbędny moduł i odczyt ponad 1000 wierszy

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architectural Fitness
- **Location**: Faza 4 — „Odczyt”
- **Detail**: Nowy `src/lib/approved-schedules.ts` czyta tabele, których jedynymi właścicielami są `schedules.ts`, `assignments.ts` i `approvals.ts`. Jeden zbiorczy odczyt przypisań przy 30 osobach × 5 zmian × 7 tygodni to 1050 wierszy, więc strażnik 1000 wierszy dawałby stale „nie udało się sprawdzić”. Plan nie mówi też, które „dziś” dostaje reguła (`src/pages/absences/index.astro:25` liczy dziś w UTC).
- **Fix A ⭐ Recommended**: Istniejące odczyty per grafik: `listSchedules` (filtr `approved`, niezastąpione, start od dziś − 7), `listAssignments`, `getApprovalShifts`, tylko dla grafików nakładających się na zatwierdzone nieobecności; „dziś” z `warsawDate`; ponad 15 grafików albo obcięta lista sięgająca progu daje uwagę „nie udało się sprawdzić”.
  - Strength: zero nowego kodu odczytu, własność tabel zachowana, limit 1000 na grafik jak na stronie obsadzania.
  - Tradeoff: 1 + 2N zapytań (Workers Free: 50 na żądanie), stąd próg N.
  - Confidence: HIGH — funkcje istnieją (`schedules.ts:132`, `assignments.ts:86`, `approvals.ts:88`).
  - Blind spot: czas CPU na produkcji niezmierzony.
- **Fix B**: Nowe odczyty zbiorcze w modułach-właścicielach, zawężone do osób i grafików z nieobecnościami.
  - Strength: stała liczba trzech zapytań.
  - Tradeoff: trzy nowe funkcje z testami; sufit 1000 zostaje w sezonie urlopowym.
  - Confidence: MEDIUM — realnych wolumenów nie znamy.
  - Blind spot: długie listy `.in()` niesprawdzone.
- **Decision**: FIXED (Fix A)

### F3 — Wariant „refused” bez odpowiedzi trasy

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 2 — „Moduł danych” i „Trasa”
- **Detail**: `createAbsence` ma rozróżniać `refused` (42501), ale kontrakt `POST /api/my-absences` nie daje mu odpowiedzi. Dziś każdy taki błąd jest logowany przez `writeFailure` (`src/lib/absences.ts:163-167`) i nowy wariant mógłby ten log zgubić.
- **Fix**: Usunąć wariant `refused`; nowy jest tylko `limit_reached`, reszta zostaje `failed` z logiem.
- **Decision**: FIXED (Fix in plan)

### F4 — Faza 5 pomija README i zapis decyzji

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 5 — „Dokumentacja”
- **Detail**: `README.md` ma tabelę tras (`:195-201`) i opisuje nieobecności jako tylko dla planisty. Otwarte pytanie roadmapy przy S-13 (czy zgłoszenie liczy się jak zatwierdzone) i decyzja D7 w `work-time-rules.md` nie dostaną zapisu rozstrzygnięcia.
- **Fix**: Dodać do Fazy 5 `README.md`, adnotację przy S-13 w roadmapie i przy D7.
- **Decision**: FIXED (Fix in plan)
