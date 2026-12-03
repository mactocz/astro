<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Vacation decision Implementation Plan

- **Plan**: `context/changes/vacation-decision/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-02
- **Verdict**: REVISE (po poprawkach z triage z 2026-12-02: SOUND)
- **Findings**: 0 critical, 3 warnings, 3 observations

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | WARNING |
| Lean Execution        | PASS    |
| Architectural Fitness | WARNING |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

25/25 ścieżek ✓, 6/6 nowych plików jeszcze nie istnieje ✓, symbole ✓, brief↔plan ✓, Progress↔Fazy ✓

Potwierdzone analizą statyczną (niczego nie uruchamiano): zmiana samego `status` przechodzi przez obecne wyzwalacze; planista nie ma prawa usuwać pracowników, więc nowy wyzwalacz usuwania nie zmienia kaskady; `schedule_approval_shifts` ma klucz obcy bezpośrednio do `schedules`; nie widać ryzyka zakleszczenia z `approve_schedule`; lista kroków smoke w planie jest kompletna; PRD nie kłóci się z blokadą wniosków.

## Findings

### F1 — Obsada „po zdjęciu osoby” liczy też innych nieobecnych

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — realny kompromis; warto się zatrzymać
- **Dimension**: End-State Alignment
- **Location**: Phase 2, reguła wpływu
- **Detail**: Plan liczy (przypisani w komórce − 1) wobec wymaganej obsady. Akceptacja zostawia przypisania, więc osoba z wcześniej zaakceptowanym urlopem albo L4 nadal jest liczona. Przykład: zmiana wymaga 2, przypisani A, B i C, a A ma już urlop. Strona wniosku B pokaże „2 z 2, komplet”, a zostanie tylko C.
- **Fix A ⭐ Recommended**: Nie liczyć też osób z zatwierdzoną nieobecnością w czasie zmiany i napisać to („1 z 2, brakuje 1 (nieobecne także: 1)”).
  - Strength: Odpowiada na pytanie, czy zmiana będzie obsadzona; `listAbsencesOverlapping` istnieje i pilnuje kompletności odczytu.
  - Tradeoff: Jedno zapytanie więcej; liczba różni się od tabeli pokrycia, która liczy nieobecnych.
  - Confidence: HIGH — odczyt i reguła kolizji są w kodzie.
  - Blind spot: Czekające wnioski innych osób nie są odejmowane.
- **Fix B**: Zostawić liczbę jak w tabeli pokrycia i dopisać „w tym z zatwierdzoną nieobecnością: 1” (bez „komplet”).
  - Strength: Jedna definicja obsady w całej aplikacji.
  - Tradeoff: Planista sam odejmuje.
  - Confidence: MEDIUM — dopisek łatwo przeoczyć.
  - Blind spot: Brak istotnych.
- **Decision**: FIXED (Fix A)

### F2 — Odczyt wpływu bierze wszystkie grafiki z okna

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — realny kompromis; warto się zatrzymać
- **Dimension**: Blind Spots
- **Location**: Phase 2, odczyt
- **Detail**: Plan czyta do 30 grafików z okna, ze wszystkimi komórkami i przypisaniami, i dopiero w nich szuka osoby. (a) Limit zajmują też grafiki bez tej osoby i porzucone szkice; przy długim wniosku odpadają późniejsze, a „Zaakceptuj” zostaje aktywne. (b) Do 30 × 350 komórek z przypisaniami przy medianie CPU 9,66 z 10 ms. (c) Sprawdzana jest tylko liczba grafików; ucięta tablica zagnieżdżona wyglądałaby jak brak kolizji. (d) Remis na 30. miejscu przy tym samym `start_date` nie jest rozstrzygnięty.
- **Fix**: Najpierw przypisania tej osoby w oknie (z dokładną liczbą), potem odczyt z planu tylko dla tych grafików, w porządku (`start_date`, `id`); brak któregoś z tych przypisań w drugim wyniku to błąd odczytu.
  - Strength: Limit przestaje być realny, mniej danych, tani test kompletności.
  - Tradeoff: 3 zapytania zamiast 2 (ok. 6 z 50 na stronę).
  - Confidence: MEDIUM — filtr po zagnieżdżonej kolumnie nie był próbowany na PostgREST.
  - Blind spot: Czas CPU nowej strony zmierzymy dopiero po wdrożeniu.
- **Decision**: FIXED (Fix in plan)

### F3 — Kontrakt PUT przeczy wyzwalaczowi

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Plan Completeness
- **Location**: Phase 1, trasy i hooki
- **Detail**: Plan mówi, że `PUT` i `DELETE` odpowiadają 409 dla wniosku, ale wyzwalacz przepuszcza zapis bez zmian, więc taki `PUT` da 200. Implementujący musi zgadywać, czy trasa ma odmawiać sama.
- **Fix**: „`PUT` zmieniający rodzaj lub dni oraz `DELETE` → 409 `request_locked`; zapis bez zmian → 200 jak dziś; trasa nie sprawdza tego sama.”
- **Decision**: FIXED (Fix in plan)

### F4 — Pytanie o akceptację liczy zmiany podwójnie

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Blind Spots
- **Location**: Phase 2, strona wniosku
- **Detail**: Obowiązująca wersja i szkic nowej wersji wchodzą obie, więc ta sama zmiana liczy się dwa razy w „Kolidujące zmiany: N”.
- **Fix**: N to unikalne pary dzień + zmiana; lista po grafikach bez zmian.
- **Decision**: FIXED (Fix in plan)

### F5 — NULL jako decyzja omija PT422

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Plan Completeness
- **Location**: Phase 1, migracja
- **Detail**: Zwykłe `not in` przepuści `NULL`; błąd wyjdzie dopiero na `NOT NULL` kolumny (23502).
- **Fix**: W kontrakcie „`NULL` albo inna wartość → `PT422`” i przypadek w smoke.
- **Decision**: FIXED (Fix in plan)

### F6 — Trzecia kopia kolejności „najsilniejszej” nieobecności

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Architectural Fitness
- **Location**: Phase 3, reguła
- **Detail**: Opisana w planie kolejność istnieje już jako prywatne `compareStrength` (`src/lib/services/absence.ts:314`) i `compareAbsenceSpans` (`src/lib/services/rules.ts:216`).
- **Fix**: Wyeksportować `compareStrength` i użyć w `my-schedule.ts`.
- **Decision**: FIXED (Fix in plan)
