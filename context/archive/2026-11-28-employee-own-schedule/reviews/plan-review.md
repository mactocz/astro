<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Employee own schedule Implementation Plan

- **Plan**: context/changes/employee-own-schedule/plan.md
- **Mode**: Deep
- **Date**: 2026-11-28
- **Verdict**: REVISE
- **Verdict after triage**: SOUND (wszystkie 4 ustalenia naprawione w planie, 2026-11-28)
- **Findings**: 0 critical 3 warnings 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | WARNING |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | WARNING |
| Plan Completeness | WARNING |

## Grounding

13/13 istniejących ścieżek ✓, symbole ✓, 4 planowane nowe pliki jeszcze nie istnieją ✓, brief↔plan ✓, Progress↔fazy 20/20 ✓. Weryfikację w kodzie wykonał osobny subagent: SQL funkcji, dane testowe w smoke i zasięg zmiany przekierowań są wykonalne.

## Findings

### F1 — Testowe grafiki z produkcji pokażą się pracownikom

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — realny kompromis; warto się zatrzymać
- **Dimension**: Blind Spots
- **Location**: Phase 4 — Wdrożenie; Migration Notes
- **Detail**: Zatwierdzenia nie da się cofnąć, a aplikacja nie usuwa grafików. Na produkcji zatwierdzano grafiki testowe (`context/deployment/deploy-plan.md:182`; `context/archive/2026-11-26-schedule-approval/plan.md:312`: „którego nie da się później usunąć”). Po wdrożeniu pracownik z kontem, który jest w ich składzie, zobaczy je jak prawdziwe, także przez 12 miesięcy pod „Pokaż wcześniejsze”. Plan nie przewiduje żadnego sprawdzenia.
- **Fix A ⭐ Recommended**: przed wdrożeniem zapytanie tylko do odczytu (zatwierdzone grafiki z osobami mającymi konto) i decyzja autora, które testowe usunąć ręcznie w SQL Editor
  - Strength: pracownik nie zaczyna od danych testowych; bez zmian w kodzie.
  - Tradeoff: ręczny, nieodwracalny DELETE na produkcji.
  - Confidence: MEDIUM — baza produkcyjna nie była czytana.
  - Blind spot: liczba takich grafików i ich składy są nieznane.
- **Fix B**: zaakceptować i zapisać w „Open Risks”
  - Strength: zero operacji na produkcji; wystarczy, jeśli konta pracowników są tylko testowe.
  - Tradeoff: ktoś może wziąć test za swój grafik.
  - Confidence: MEDIUM — zależy od tego, kogo zaproszono.
  - Blind spot: jak wyżej.
- **Decision**: FIXED (Fix A; zapytanie w planie obejmuje wszystkie zatwierdzone grafiki z liczbą kont, bo osoba zaproszona później też je zobaczy)

### F2 — Powracający pracownik ląduje na stronie szablonu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — realny kompromis; warto się zatrzymać
- **Dimension**: End-State Alignment
- **Location**: Phase 4 — Przekierowania; Desired End State
- **Detail**: Plan przekierowuje tylko tuż po logowaniu i ustawieniu hasła. Sesja trwa miesiącami (ciasteczko `@supabase/ssr` 400 dni; `timebox` i `inactivity_timeout` wyłączone w `supabase/config.toml`), więc typowe wejście to adres główny przy aktywnej sesji. `/` pokazuje angielskie „10x Astro Starter” z przyciskiem „Sign In” (`src/components/Welcome.astro:23-34`); do grafiku są dwa kliknięcia. „Brak dostępu” daje pracownikowi tylko wylogowanie (`src/pages/access-denied.astro:21-35`).
- **Fix A ⭐ Recommended**: zalogowany pracownik na `/` dostaje przekierowanie na `/my-schedule`; link „Mój grafik” na „Brak dostępu”
  - Strength: każde zwykłe wejście kończy się na grafiku; smoke odwiedza `/` tylko anonimowo (`scripts/smoke.mjs:6540`).
  - Tradeoff: wychodzi poza decyzję „po logowaniu i ustawieniu hasła”.
  - Confidence: HIGH — jedna linia w `src/pages/index.astro` bez innej logiki.
  - Blind spot: None significant.
- **Fix B**: tylko link „Mój grafik” w `Topbar.astro` i na „Brak dostępu”
  - Strength: `/` zachowuje się jak dziś.
  - Tradeoff: nadal strona szablonu i dodatkowe kliknięcie.
  - Confidence: HIGH — sama zmiana znaczników.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A)

### F3 — Instrukcje smoke zaprowadzą implementację w błędy

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Plan Completeness
- **Location**: Phase 1 — Smoke funkcji; Phase 3 — Smoke strony
- **Detail**: (1) helpery `approvalDatabaseSteps` mają stałe id i datę (`scripts/smoke.mjs:5305-5335`), potrzebny nowy builder `p_inputs`; (2) `ownEmployee` zostaje przemianowany na „Smoke-Renamed” (`scripts/smoke.mjs:8312-8321`), nazwa ze stałej da PT412; (3) `p_since` nie ma wartości domyślnej, więc anonimowe wywołanie bez argumentu da 404 zamiast odmowy 401; (4) nazwy zmian i etykiety mogą mieć ten sam prefiks, więc brak etykiet trzeba sprawdzać po dokładnym tekście; (5) lista „nadal pusta” pomija `schedule_staffing`, `schedule_summaries` i `absences`.
- **Fix**: dopisać te pięć punktów do kontraktów smoke w fazach 1 i 3.
- **Decision**: FIXED

### F4 — Planista nie wie, że zatwierdzenie publikuje grafik

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Blind Spots
- **Location**: Phase 3 (brak w planie)
- **Detail**: Po S-11 „Zatwierdź” pokazuje grafik pracownikom, a potwierdzenie mówi tylko o blokadzie edycji (`src/components/schedules/ApprovalSection.tsx:78`).
- **Fix**: dodać do potwierdzenia zdanie „Pracownicy z kontem zobaczą swoje zmiany z tego grafiku.”
- **Decision**: FIXED
