<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Schedule generation

- **Plan**: context/changes/schedule-generation/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-11-28
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Evidence

- Na scalonym `master` (`041d4cc`): `npx astro sync`, `npm run lint`, `npx astro check` (0 błędów), `npm test` (2204 testy) i `npm run build` zakończone kodem 0. `npm run smoke` nie był uruchamiany ponownie lokalnie; job `smoke` w CI dla `041d4cc` przeszedł.
- Zakres: `git diff f4b31eb..HEAD`. Brak pozycji MISSING i brak naruszeń „What We're NOT Doing”. Dodatki spoza planu (`formatRemovalSummary`, czyste funkcje mapy wpisów, blokada przycisków po odpowiedzi wymagającej odświeżenia) obsługują zaplanowane zachowanie.
- Faza 4: sprawdzony tylko zapis w `context/deployment/deploy-plan.md`; działanie na produkcji potwierdził autor.
- Nie zgłoszono ponownie przyjętych ryzyk: limit 1000 przypisań (F1 przeglądu planu), brak widoku innych grafików z tego samego tygodnia, algorytm zachłanny, brak liczenia reguł przy zapisie.

## Findings

### F1 — Po utraconej odpowiedzi siatka rozjeżdża się z bazą

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useGeneration.ts:45-46, 136-139, 155-157
- **Detail**: Gdy `POST .../generated` zapisze propozycję, a odpowiedź zginie w sieci, strona mówi „Nie udało się zapisać propozycji. Spróbuj ponownie.” i nie żąda odświeżenia. Wpisy są w bazie, ale nie ma ich w siatce, wskazaniach ani godzinach, i można dalej klikać. Dopiero ponowne „Wygeneruj” lub zatwierdzenie odpowiada `schedule_changed`. To samo dotyczy `DELETE`.
- **Fix**: Przy wyjątku `fetch` i przy statusie 500 lub wyższym, dla obu żądań, ustawić `reload: true` z komunikatem, że nie wiadomo, czy zmiany się zapisały, i trzeba odświeżyć stronę.
- **Decision**: FIXED (5xx i utracona odpowiedź żądają odświeżenia; zachowanie w przeglądarce nie sprawdzone)

### F2 — Test blokady `weekly_hours` niczego nie dowodzi

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/services/generator.test.ts:237-242
- **Detail**: Plan wymaga dowodu, że istniejące `weekly_hours` blokuje osobę. Przypadek używa zmian po 13 h, więc osoba ma też `daily_hours`, które blokuje samo. Sprawdzone: po usunięciu `"weekly_hours"` z `BLOCKING_RULES` wszystkie 37 testów przechodzi (dla `daily_hours` i `weekly_rest` testy się czerwienią). Regresja dopuściłaby dokładanie zmian osobie ponad 48 h, bo klucz tego wskazania się nie zmienia.
- **Fix**: Zestaw, w którym jedynym krytycznym wskazaniem jest `weekly_hours` (`toStrictEqual(["weekly_hours"])`), a kandydat sam nie tworzy innego; potwierdzić, że test pada po usunięciu reguły.
- **Decision**: FIXED (nowy przypadek; bez reguły weekly_hours test się czerwieni)

### F3 — Ręczne kliknięcie może zostać w bazie jako `generated`

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/assignments.ts:136-138; src/components/hooks/useAssignments.ts
- **Detail**: Gdy widok jest nieaktualny (druga karta albo przypadek z F1) i planista klika komórkę, w której baza ma już wpis `generated`, `addAssignment` go nie zmienia (`ignoreDuplicates`), a siatka pokazuje wpis ręczny. Późniejsze „Usuń wygenerowane” skasuje świadomą decyzję planisty, wbrew zapowiedzi, że ręczne zostają.
- **Fix A ⭐ Recommended**: Naprawić F1 i opisać przypadek dwóch kart w `CLAUDE.md` jako przyjęty.
  - Strength: Bez dodatkowego zapytania przy każdym kliknięciu (p50 CPU jest już przy 9,13 ms).
  - Tradeoff: Przy dwóch otwartych kartach wpis nadal może zniknąć.
  - Confidence: MEDIUM — zależy od tego, jak często planista pracuje w dwóch kartach.
  - Blind spot: Nie sprawdzono tego scenariusza w przeglądarce.
- **Fix B**: W `addAssignment` przed zapisem usuwać wpis `generated` o tym samym kluczu, żeby kliknięcie zawsze dawało wpis `manual`.
  - Strength: Usuwa problem w źródle, bez migracji.
  - Tradeoff: Drugie zapytanie przy każdym kliknięciu, dwa kroki bez transakcji, nowe kroki smoke.
  - Confidence: MEDIUM — planista ma `delete` i `insert`, ale koszt CPU nie jest zmierzony.
  - Blind spot: Wpływ na istniejące kroki smoke dla tras przypisań.
- **Decision**: FIXED via Fix A (F1 naprawione, przypadek dwóch kart przyjęty i opisany w CLAUDE.md)

### F4 — `DELETE` z nieaktualnej karty usuwa propozycję, której nie pokazała

- **Severity**: 🔭 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useGeneration.ts:142-153
- **Detail**: `DELETE` nie sprawdza aktualności strony (zgodnie z planem). Karta ze starą propozycją skasuje też nowszą, wygenerowaną w drugiej karcie, usunie z widoku tylko swoje wpisy i nie poprosi o odświeżenie.
- **Fix**: Gdy `removed` różni się od liczby wygenerowanych wpisów w siatce, pokazać prośbę o odświeżenie.
- **Decision**: FIXED (inna liczba usuniętych niż w siatce żąda odświeżenia; nie sprawdzone w przeglądarce)

### F5 — Fokus klawiatury może ginąć po „Wygeneruj” i „Usuń”

- **Severity**: 🔭 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/schedules/GenerationSection.tsx:85-132
- **Detail**: Kliknięty przycisk dostaje `disabled` na czas działania, a „Usuń” znika razem z potwierdzeniem, więc fokus może spaść na `body`. Prawdopodobne, nie sprawdzone w przeglądarce; autor przeszedł punkt 3.4 (klawiatura i czytnik). `ApprovalSection` ma podobny wzorzec.
- **Fix**: Na czas działania `aria-disabled` z ignorowaniem kliknięcia, a po usunięciu fokus na „Wygeneruj”.
- **Decision**: SKIPPED

### F6 — Komunikat po generowaniu zostaje po ręcznych zmianach

- **Severity**: 🔭 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useGeneration.ts:88-90
- **Detail**: Po „Obsada jest pełna.” można odklikać wpisy, a zdanie nadal tam jest, obok tabeli obsady z brakami. `cancel()` zamyka tylko potwierdzenie.
- **Fix**: Czyścić `notice` przy kliknięciu zmiany w siatce.
- **Decision**: FIXED (kliknięcie w siatce czyści komunikat; nie sprawdzone w przeglądarce)

### F7 — Zdanie „nie można nikogo dodać” podaje czasem złą przyczynę

- **Severity**: 🔭 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/generator.ts:294-300
- **Detail**: Zdanie mówi o krytycznym naruszeniu także wtedy, gdy przyczyną jest to, że wszyscy z grafiku mają już tę zmianę (wymagana liczba większa niż skład). Zdania były zatwierdzone przez autora (1.4).
- **Fix**: Usunąć z pierwszego zdania słowa „bez krytycznego naruszenia” i poprawić test.
- **Decision**: FIXED (zdanie bez „bez krytycznego naruszenia”)

### F8 — Pomiar CPU (4.2) jest niepełny

- **Severity**: 🔭 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/deployment/deploy-plan.md, „Czas CPU po S-09”
- **Detail**: Plan wymagał liczby wyników `exceededCpu` i w miarę możliwości osobnych wartości dla trasy `generated` i strony obsadzania. `exceededCpu` nie sprawdzono, a p99 (36,9 ms) przekracza limit 10 ms. Decyzja „Free bez zmian” opiera się na wyzwalaczu, którym jest właśnie wynik inny niż `ok`.
- **Fix**: Odczytać „Exceeded CPU” w metrykach Workera w Cloudflare i dopisać liczbę do `deploy-plan.md`.
- **Decision**: PENDING
