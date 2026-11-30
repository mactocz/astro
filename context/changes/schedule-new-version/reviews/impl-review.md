<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Schedule new version Implementation Plan

- **Plan**: `context/changes/schedule-new-version/plan.md`
- **Scope**: Full plan (w fazie 4 otwarte tylko kroki produkcyjne 4.7 i 4.8; jej kod sprawdzony)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-11-30
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Weryfikacja

- Odchylenia (sub-agent): brak elementów brakujących; jedno drobne (komunikaty z `VERSION_MESSAGES` czyta tylko hook, trasy zwracają same kody, jak w kontrakcie tras).
- Bezpieczeństwo i jakość (sub-agent): bez ustaleń krytycznych; autoryzacja, izolacja danych pracownika i blokady bez zastrzeżeń (z lektury SQL).
- Kryteria automatyczne na `b8fedac`: `migration up --local` bez zaległości, `npm test` 2310/2310, `npm run lint`, `astro check`, `npm run build` czyste, `npm run smoke` 1276 kroków, 0 błędów.
- Kroki ręczne: 1.4–1.7, 3.4–3.8, 4.5–4.6 odhaczone po potwierdzeniu autora; 4.7–4.8 oczekują na wdrożenie.

## Po triage

Wszystkie cztery ustalenia poprawione 2026-11-30 (`follow-ups/review-fixes.md`). Po poprawkach: `npm test` 2311/2311, `npm run lint`, `astro check`, `npm run build` czyste, `npm run smoke` 1276 kroków, 0 błędów; kontrola uszkodzenia nowego testu: czerwony na starym kodzie.

## Findings

### F1 — Odwrotna kolejność wdrożenia pokazałaby każdemu, że nie ma go w grafiku

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — rzeczywisty kompromis; warto pomyśleć przed decyzją
- **Dimension**: Safety & Quality
- **Location**: `src/lib/my-schedule.ts:51-52`, `src/lib/services/my-schedule.ts:121`
- **Detail**: Gdyby nowy kod trafił na produkcję przed migracją, funkcja nie zwróciłaby `on_roster`, więc `removed: !onRoster` dałoby `true`. Każdy pracownik przeczytałby przy każdym tygodniu „nowa wersja Cię nie obejmuje”, bez błędu i bez śladu w logach. Kolejność opisuje `deploy-plan.md`, ale nic jej nie wymusza, a stan wdrożenia S-11 nie jest zapisany.
- **Fix A ⭐ Recommended**: Czytać brak pola jako stan sprzed wersji: `onRoster: row.on_roster !== false`, `changed: row.changed === true`, plus jeden test.
  - Strength: Przy starej bazie wersji nie ma, więc pracownik widzi dokładnie to, co w S-11, czyli prawdę.
  - Tradeoff: Niezgodność schematu nie jest widoczna w „Mój grafik”; ujawnią ją strony planisty, które wtedy kończą się błędem.
  - Confidence: HIGH — dwie linie i test.
  - Blind spot: Przyszłe usunięcie kolumny z funkcji też przeszłoby po cichu.
- **Fix B**: Rzucać błąd, gdy `on_roster` lub `changed` nie jest wartością logiczną, jak moduł robi dla uciętej odpowiedzi.
  - Strength: Zgodne z istniejącą zasadą modułu: niepełnej odpowiedzi nie pokazujemy.
  - Tradeoff: Do czasu `db push` „Mój grafik” nie działa wcale.
  - Confidence: HIGH — ten sam wzorzec co kontrola liczby wierszy.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A)

### F2 — Strona obsadzania robi zbędne odczyty

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Safety & Quality
- **Location**: `src/pages/schedules/[id]/assign.astro:79`, `:93-103`
- **Detail**: Dla oryginalnego szkicu (wersja 1) czytane są wersje serii, choć nie może ich być więcej niż jedna. W szkicu wersji `getApproval` robi trzy zapytania w dwóch rundach i parsuje wskazania oraz osoby, a potrzebne są tylko zmiany z migawki. Worker ma już p99 CPU powyżej limitu 10 ms.
- **Fix**: Dla szkicu wersji 1 nie czytać serii; dodać w `approvals.ts` odczyt samych zmian z migawki (z kontrolą liczby wierszy).
- **Decision**: FIXED

### F3 — Dwa kroki ręczne nie zostawiły dowodu zgodnego z tytułem

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Success Criteria
- **Location**: `plan.md`, kroki 1.5, 1.7 i 4.5
- **Detail**: Test dwóch połączeń (1.5, 1.7) został wykonany 2026-11-30, ale jego wynik nie jest zapisany w repozytorium (S-08 miał `reviews/lock-test.md`). Krok 4.5 brzmi „Na telefonie”, a przed wdrożeniem dało się go sprawdzić tylko lokalnie w przeglądarce.
- **Fix**: Zapisać wynik testu w `reviews/lock-test.md` (druga sesja czekała 5,8 s: `PT409` z `id` szkicu, potem `PT423`; dane testowe usunięte), a telefon sprawdzić przy 4.8 (krok 4 w `deploy-plan.md` już tego wymaga).
- **Decision**: FIXED

### F4 — Drobne zmiany poza planem

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Scope Discipline
- **Location**: `src/pages/schedules/index.astro:75-76`, `context/deployment/deploy-plan.md` (krok 5 S-12), `src/components/hooks/useScheduleVersion.ts:63-64`
- **Detail**: Tabela listy przewija się w poziomie; `deploy-plan.md` dostał nieodwracalny SQL usuwający testową serię z podglądem przed nim; nieznane `id` przy tworzeniu wersji ma własny komunikat. Wszystkie nieszkodliwe i spoza „Changes Required”.
- **Fix**: Dopisać w planie krótki aneks z tymi trzema zmianami, żeby plan pozostał źródłem prawdy.
- **Decision**: FIXED
