<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Vacation request (S-14)

- **Plan**: context/changes/vacation-request/plan.md
- **Mode**: Deep
- **Date**: 2026-12-01
- **Verdict**: REVISE → SOUND (po poprawkach z triage)
- **Findings**: 0 critical, 3 warnings, 3 observations

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | PASS    |
| Lean Execution        | PASS    |
| Architectural Fitness | PASS    |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

Sprawdzone ścieżki z planu istnieją (migracja jest nowa), sprawdzone symbole znalezione, brief↔plan zgodne, Progress↔fazy 24/24. `docs/reference/contract-surfaces.md` i `context/foundation/lessons.md` nie istnieją. Plan i przegląd pochodzą z tej samej sesji; kod i `smoke.mjs` sprawdził dodatkowo osobny agent tylko do odczytu: nie znalazł drogi, którą pracownik mógłby nadać sobie zatwierdzony urlop, ani niewymienionych w planie wywołujących zmieniane funkcje. Testów ani smoke nie uruchamiano.

## Findings

### F1 — Limit wniosków przeczy definicji wniosku

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Faza 1 — Migracja (funkcja limitu)
- **Detail**: Overview definiuje wniosek jako `vacation` + `requested` i mówi, że ta sama definicja obowiązuje w bazie, a kontrakt limitu liczył każdy `vacation` bez względu na status. Od S-15 zaakceptowane i odrzucone urlopy zostałyby `reported_by = employee` (zmiana samego statusu nie przejmuje wpisu, `20261130120000_employee_absences.sql:108-114`), zajęłyby miejsca w limicie, a nowa polityka nie pozwoliłaby ich usunąć, choć komunikat to doradza.
- **Fix A ⭐ Recommended**: W grupie urlopu liczyć tylko `status = 'requested'`; grupę wybierać po `new.type`.
  - Strength: Zgodne z jedną definicją; decyzja zwalnia miejsce.
  - Tradeoff: Urlopy po decyzji nie mają limitu, ale każdy wymaga wcześniej decyzji planisty.
  - Confidence: HIGH — przeczytane wyzwalacze i polityki.
  - Blind spot: Zasady S-15 nie są jeszcze zaprojektowane.
- **Fix B**: Zostawić liczenie po rodzaju i zapisać jako świadomy wyjątek dla S-15.
  - Strength: Limit obejmuje też wiersze po decyzji.
  - Tradeoff: S-15 musi o tym pamiętać; brief trzeba poprawić.
  - Confidence: MEDIUM — zależy od tego, kiedy powstanie S-15.
  - Blind spot: Bez S-15 różnica nie ma skutków.
- **Decision**: FIXED (Fixed via Fix A)

### F2 — Zmiana kroku smoke „of a vacation” zepsuje dwa następne

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 1 — Smoke bazy
- **Detail**: Udany zapis urlopu zostawia nowy wiersz pracownika, więc dokładny odczyt (`scripts/smoke.mjs:8217-8225`) i sprzątanie (`:8231-8235`) przestałyby się zgadzać. Pomocniki `asReport` i `storedReport` (`:8010-8011`) zakładają status `approved`.
- **Fix**: Przypadek udany w osobnym bloku, który od razu usuwa swój wiersz; wariant pomocników dla wniosku; jawny `status` w fiksturach service-role.
- **Decision**: FIXED (Fix in plan)

### F3 — Podpowiedź każe najpierw usunąć wniosek

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Faza 3 — Strona wniosku
- **Detail**: Tekst strony wniosku kazał usunąć wniosek, a potem dodać urlop. Po usunięciu planista nie widzi już osoby ani dat, a przerwanie w połowie gubi urlop bez śladu.
- **Fix**: Odwrócić kolejność: najpierw dodać nieobecność, potem usunąć wniosek.
- **Decision**: FIXED (Fix in plan)

### F4 — Dokumentacja pomija AGENTS.md i dwa zdania w README

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 4 — Dokumentacja
- **Detail**: `AGENTS.md:22` mówi, że `requested` pochodzi tylko z klucza service-role; `README.md:117` i `:231`, że wniosków jeszcze nie ma. Karta panelu mówi „Wpisuj je, poprawiaj i usuwaj” (`src/pages/planner/index.astro:41`), a wniosku poprawić nie można.
- **Fix**: Dopisać te miejsca do kontraktów Faz 3 i 4.
- **Decision**: FIXED (Fix in plan)

### F5 — Niedopowiedziane, gdzie widać informację o wnioskach

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 3 — Licznik i widok wniosków
- **Detail**: Nie było wiadomo, czy informacja pojawia się przy `?all=1`, przy `?requests=1` i przy pustej liście, ani czy `<dni>` w opisie linku zawiera liczbę dni. Smoke porównuje dokładnie uwagi i linki widoku (`scripts/smoke.mjs:3786`, `:3792`, `:4063`).
- **Fix**: Widok domyślny i `?all=1`, także przy pustej liście, nie na `?requests=1`; własne atrybuty; zakres dat bez liczby dni.
- **Decision**: FIXED (Fix in plan)

### F6 — Widok wniosków i tak sprawdza kolizje

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Faza 3 — `/absences?requests=1`
- **Detail**: Strona czyta listę grafików, zanim stwierdzi, że bez zatwierdzonych nieobecności nic nie koliduje (`src/pages/absences/index.astro:55`, `src/lib/services/approved-collisions.ts:54-57`). To zbędne zapytanie, a jego błąd pokazałby mylącą uwagę o niesprawdzonych kolizjach.
- **Fix**: W widoku wniosków pomijać sprawdzanie kolizji.
- **Decision**: FIXED (Fix in plan)
