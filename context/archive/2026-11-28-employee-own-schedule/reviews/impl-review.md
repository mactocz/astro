<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Employee own schedule Implementation Plan

- **Plan**: context/changes/employee-own-schedule/plan.md
- **Scope**: Full plan (zakres `git diff 0c6bc60..33b62b2`); w fazie 4 przejrzany kod i dokumentacja, a jej punkty ręczne 4.5–4.8 czekają na wdrożenie
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-11-29
- **Verdict**: APPROVED
- **Findings**: 0 critical 1 warning 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Weryfikacja

- Wszystkie punkty „Changes Required” faz 1–4 to MATCH; żadna granica „What We're NOT Doing” nie jest przekroczona. Dodatki: krok smoke dowodzący migawki (zgłoszony przy fazie 1) oraz statusy w `change.md` i roadmapie.
- Automaty uruchomione ponownie: `supabase migration up --local` (nic do zastosowania), `npm test` 2259, `lint`, `astro check`, `build`, `npm run smoke` 1157 kroków. Wszystko przechodzi.
- Punkty ręczne 1.4 i 3.5–3.8 potwierdził autor. 3.5 sprawdzone dodatkowo zrzutem w ramce 360 px: `scrollWidth` 360, żaden element nie wystaje, długa nazwa się łamie.
- Punkty 4.5, 4.7, 4.8 i 4.6 są otwarte (wdrożenie).
- Nie znaleziono drogi do cudzych danych.

## Findings

### F1 — Kwadratowe wykrywanie nakładania w widoku „wcześniejsze”

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/my-schedule.ts:89-91, 132-139
- **Detail**: Każdy tydzień jest porównywany z każdym, a każde porównanie liczy `periodEnd` (parsowanie i formatowanie daty). `?past=1` czyta od dziś − 372 bez górnej granicy, więc po roku to ponad 55 tygodni, a zatwierdzonych duplikatów aplikacja nie usunie. Pomiar zbundlowanego kodu (Node, komputer): 55 tygodni 5–8 ms, 80 tygodni 11 ms, 110 tygodni 20 ms; to sama usługa, bez renderowania. Limit Workers Free to 10 ms CPU. Widok domyślny jest bez problemu (3 tygodnie: 0,1 ms).
- **Fix**: wszystkie okresy mają 7 dni, więc po posortowaniu po dacie początkowej wystarczy porównać z sąsiadami (n − 1 porównań); istniejące testy pokrywają zachowanie. W `deploy-plan.md` dopisać pomiar CPU także dla `?past=1`.
  - Strength: koszt rośnie liniowo; zmiana w jednej funkcji.
  - Tradeoff: poprawność opiera się na stałej długości okresu (7 dni), co trzeba zapisać w komentarzu.
  - Confidence: HIGH — koszt zmierzony na prawdziwym kodzie.
  - Blind spot: czas na Workers może różnić się od zmierzonego na komputerze.
- **Decision**: FIXED (porównanie tylko z sąsiadami w `overlapFlags`; nowy test łańcucha; pomiar po poprawce: 55 tygodni 0,9 ms, 110 tygodni 1,4 ms; pomiar `?past=1` dopisany do `deploy-plan.md`)

### F2 — Przed nieodwracalnym DELETE na produkcji nie ma kroku podglądu

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Safety & Quality
- **Location**: context/deployment/deploy-plan.md (S-11, krok 1)
- **Detail**: `delete from public.schedules where id = '<id>'` usuwa kaskadowo obsadę, skład, przypisania, rekord zatwierdzenia i migawki. Źle skopiowane id usuwa prawdziwy zatwierdzony grafik na zawsze.
- **Fix**: dodać przed usunięciem `select id, start_date, label from public.schedules where id = '<id>';`, a w `delete` klauzulę `returning id, start_date, label`.
- **Decision**: FIXED (`select` i `delete` w osobnych uruchomieniach, żeby podgląd naprawdę poprzedzał usunięcie)

### F3 — Dokumentacja nie mówi, że usunięcie z poprawionego grafiku nie ukrywa starych zmian

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Safety & Quality
- **Location**: CLAUDE.md (punkt o S-11)
- **Detail**: Plan świadomie to akceptuje, ale `CLAUDE.md` mówi tylko, że grafiki o wspólnych dniach pokazują się wszystkie z uwagą. Osoba usunięta z poprawionego grafiku widzi stare zmiany bez żadnej uwagi. Obejście: zostawić ją w składzie poprawionego grafiku (także bez zmian), wtedy oba tygodnie dostają uwagę.
- **Fix**: dopisać to ograniczenie i obejście w `CLAUDE.md`.
- **Decision**: FIXED

### F4 — Przekierowanie z `/` renderuje całą stronę startową w odpowiedzi 302

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🔎 MEDIUM — realny kompromis; warto się zatrzymać
- **Dimension**: Safety & Quality
- **Location**: src/pages/index.astro:7-12
- **Detail**: Ustawienie statusu i `Location` bez `return` sprawia, że Astro renderuje całą stronę startową jako treść odpowiedzi 302. To CPU na częstej ścieżce (powrót pracownika) i wzorzec niespotykany w repozytorium; powodem jest awaria reguły ESLint przy `return` we frontmatter.
- **Fix**: przenieść przekierowanie do `src/middleware.ts` (`context.redirect` po `decideAccess` dla `/` i roli `employee`), a `index.astro` przywrócić.
  - Strength: nic nie jest renderowane i znika obejście reguły ESLint.
  - Tradeoff: middleware dostaje regułę dotyczącą jednej strony.
  - Confidence: HIGH — smoke już sprawdza ten cel przekierowania.
  - Blind spot: None significant.
- **Decision**: FIXED (przekierowanie w `src/middleware.ts`, `index.astro` przywrócony do wersji sprzed S-11, `CLAUDE.md` poprawiony)

### F5 — Link na Dashboard i puste widoki bez testu automatycznego

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs; src/pages/dashboard.astro:32-38; src/pages/my-schedule.astro:56-65
- **Detail**: Żaden test nie sprawdza linku „Mój grafik” na `/dashboard` ani obu tekstów pustego widoku. Zdanie w potwierdzeniu zatwierdzenia jest renderowane po stronie przeglądarki i chroni je tylko sprawdzenie ręczne.
- **Fix**: dodać kroki smoke dla linku i obu pustych widoków (po powiązaniu wiersza pracownika, przed utworzeniem grafików testowych); zdanie w potwierdzeniu zostawić przy sprawdzeniu ręcznym.
- **Decision**: FIXED (`myEmptyScheduleSteps`)
