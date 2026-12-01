<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Employee absence report (S-13)

- **Plan**: context/changes/employee-absence-report/plan.md
- **Scope**: Phase 5 of 5
- **Reviewed phases**: 5
- **Date**: 2026-12-01
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

Kryteria sukcesu: 5.1 `npm test` 2409/2409, lint, `astro check`, build; 5.2 `npm run smoke` 1403 kroki, 0 błędów; 5.3 CI zielone na PR #25 i na `master` (`c3f29e1`). 5.4–5.6 opierają się na potwierdzeniu autora (agent nie czyta produkcji). Dokumentacja sprawdzona z kodem; w dodanych tekstach nie ma sekretów ani danych osobowych.

## Findings

### F1 — Wynik wdrożenia niepełny, a 5.6 przekracza limit z kryterium

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: context/deployment/deploy-plan.md:476-483; plan.md (wiersz 5.6)
- **Detail**: Checklista wymaga usunięcia testowych nieobecności z produkcji, a zapis tego nie potwierdza; pozostawione zgłoszenia testowe liczą się w regułach i normie. Czas CPU jest zbiorczy (p50 8,23 ms, p99 55,33 ms), bez tras. Wiersz 5.6 mówi „mieści się w limicie”, a p99 jest ok. 5,5 raza nad limitem 10 ms (autor świadomie zostaje na planie: brak `exceededCpu`). Sprawdzenia przejęcia i linku kolizji na produkcji nie zapisano.
- **Fix**: Autor potwierdza (albo wykonuje) usunięcie testowych wpisów; w `deploy-plan.md` dopisać to oraz zdanie, że 5.6 przyjęto mimo p99 ponad limit.
- **Decision**: FIXED (Fix now; autor potwierdził usunięcie testowych wpisów)

### F2 — Trzy nieprawdziwe zdania w CLAUDE.md i README

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: CLAUDE.md:64 i :66; README.md:119 i :221
- **Detail**: Opis kolizji nie zna poprawki z `951dfce`: bez zatwierdzonej nieobecności nie ma czego sprawdzać, także przy obciętej liście grafików (`approved-collisions.ts:53-60`). CLAUDE.md mówi, że link „Mój grafik” dostaje powiązany pracownik, a dostaje go każdy pracownik (`my-absences.astro:73-80`). README nadal mówi, że żadna tabela nie ma polityki dla pracownika.
- **Fix**: Poprawić te zdania zgodnie z kodem.
- **Decision**: FIXED (Fix now)

### F3 — deploy-plan i CLAUDE.md przemilczają skutki operacyjne

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/deployment/deploy-plan.md:447-454, :487-489; CLAUDE.md:61
- **Detail**: Od `db push` pracownik może też czytać swoje nieobecności i usuwać własne zgłoszenia, nie tylko zgłaszać. Po wycofaniu kodu zgłoszenia zostają, liczą się jak wpisy planisty bez oznaczenia, a pracownik nie usunie ich w aplikacji. Skutek pominiętego F1 z przeglądu faz 1–4 (jedno konto może z czasem zapełnić 500 wierszy listy planisty) nie jest opisany w CLAUDE.md.
- **Fix**: Dopisać po jednym zdaniu w tych trzech miejscach.
- **Decision**: FIXED (Fix now)
