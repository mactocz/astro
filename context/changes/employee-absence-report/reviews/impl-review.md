<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Employee absence report (S-13)

- **Plan**: context/changes/employee-absence-report/plan.md
- **Scope**: Phases 1–4 of 5
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-01
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Success criteria on HEAD `4ff8703`: `migration up --local` nic do nałożenia; `npm test` 2408/2408; `npm run lint` i `npx astro check` czyste; `npm run build` OK; `npm run smoke` 1397 kroków, 0 błędów. Pozycje ręczne 1.6, 2.5, 2.6, 3.5, 4.5 potwierdzone przez autora w sesji.

Próby w wycofanej transakcji na lokalnej bazie: upsert po wpisie planisty i insert z `created_at` odrzucone (permission denied); `update` własnego wpisu planisty zmienia 0 wierszy; `delete` bez filtra usuwa tylko własne przyszłe zgłoszenie; konto bez roli na powiązanym wierszu nie wstawi `sick_leave` (RLS) i widzi 0 wierszy.

## Findings

### F1 — Limit 10 nie ogranicza narastania zgłoszeń w czasie

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261130120000_employee_absences.sql:71-82
- **Detail**: Licznik obejmuje tylko zgłoszenia z `end_date` od dziś. Pracownik może codziennie dodać 10 jednodniowych wpisów na dziś; następnego dnia nie liczą się i nie da się ich już usunąć. Po około 50 dniach jedno konto zapełni 500 wierszy listy planisty i wypchnie z niej cudze, starsze wpisy (także trwające); planista usuwa je pojedynczo. Strażnik 1000 wierszy dla reguł nadal wytrzymuje jedno konto.
- **Fix A ⭐ Recommended**: Nowa migracja: licznik obejmuje też zgłoszenia utworzone w ostatnich 30 dniach (`end_date >= dziś or created_at > now() - interval '30 days'`), z krokiem smoke i poprawionym komunikatem limitu.
  - Strength: jedno konto dodaje najwyżej około 10 wpisów na 30 dni; `created_at` nie ma grantu zapisu (potwierdzone próbą).
  - Tradeoff: nowa migracja i zmiana komunikatu; ktoś z 10 zgłoszeniami w miesiącu poczeka lub poprosi planistę.
  - Confidence: HIGH — wynika wprost z warunku wyzwalacza.
  - Blind spot: usunięte (jeszcze przyszłe) zgłoszenia nie liczą się, ale nie narastają.
- **Fix B**: Zaakceptować ryzyko i zapisać je w CLAUDE.md w Fazie 5.
  - Strength: bez zmian w kodzie przed terminem.
  - Tradeoff: nadużycie jednego konta psuje listę planisty.
  - Confidence: MEDIUM — wymaga celowego, wielodniowego działania pracownika.
  - Blind spot: brak monitoringu, który by to wykrył.
- **Decision**: SKIPPED

### F2 — Smoke nie pilnuje kilku odmów na pierwszej ścieżce zapisu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/smoke.mjs:1653-1683 oraz `employeeReportDatabaseSteps`
- **Detail**: Konto bez roli próbuje wstawić tylko `vacation`, które odrzuca już warunek rodzaju, więc usunięcie warunku roli z polityki `insert` przeszłoby przez smoke; jego `delete` nie ma przyszłego zgłoszenia, w które mógłby trafić. Brak kroków na upsert (`on_conflict`) i zapis `created_at`. Dziś wszystko to baza odrzuca (próby powyżej). Dodatkowo komentarz `smoke.mjs:3991` nadal mówi o siedmiu polach.
- **Fix**: Dodać kroki: konto bez roli wstawia `sick_leave` i próbuje usunąć przyszłe zgłoszenie; pracownik robi upsert po wpisie planisty i insert z `created_at`; poprawić komentarz.
- **Decision**: FIXED (Fix now)

### F3 — Czas CPU listy nieobecności z kolizjami niezmierzony

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/absences/index.astro:52-76; src/lib/services/approved-collisions.ts:13-14
- **Detail**: Przy 15 grafikach strona robi około 34 podzapytań i parsuje do 15 list przypisań oraz 500 wierszy. Na Workers Free (10 ms CPU) przekroczenie kończy się błędem 1102, którego `try/catch` nie łapie, więc planista traci całą listę, a nie tylko wskazania.
- **Fix A ⭐ Recommended**: Zmierzyć w Fazie 5 (`wrangler tail`, `/absences?all=1`, punkt 5.6) i przerobić tylko, gdy limit jest przekraczany.
  - Strength: zgodne z planem i bez pracy na zapas; typowo zatwierdzonych przyszłych tygodni jest kilka.
  - Tradeoff: problem może wyjść dopiero na produkcji.
  - Confidence: MEDIUM — brak pomiaru.
  - Blind spot: zimny start Workera.
- **Fix B**: Teraz zbiorcze odczyty `.in("schedule_id", …)` w modułach-właścicielach z filtrem po osobach.
  - Strength: stała liczba podzapytań.
  - Tradeoff: nowe funkcje i testy; sufit 1000 wierszy; odwraca decyzję z przeglądu planu.
  - Confidence: MEDIUM — długie `.in()` niesprawdzone.
  - Blind spot: czy to realnie zmniejsza CPU.
- **Decision**: SKIPPED

### F4 — Długie zgłoszenie może wyłączyć wskazania kolizji

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/approved-collisions.ts:52-65
- **Detail**: Wybór grafików nie patrzy na skład, więc jedno zgłoszenie sięgające daleko w przyszłość (koniec bez limitu) czyni kandydatem każdy zatwierdzony przyszły tydzień; ponad 15 wyłącza wskazania dla wszystkich (z widoczną uwagą). Uwaga „nie udało się sprawdzić” pojawia się też przy obciętej liście grafików, gdy nie ma żadnej zatwierdzonej nieobecności.
- **Fix**: Przenieść sprawdzenie obciętej listy za filtr zatwierdzonych nieobecności (bez nich: sprawdzone, zero kandydatów); zawężania po składzie nie robić.
- **Decision**: FIXED (Fix now)

### F5 — Błąd 422 z serwera nie przenosi fokusu

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/components/hooks/useOwnAbsenceForm.ts:105-111
- **Detail**: Formularz planisty po 422 przenosi fokus na pierwsze błędne pole; formularz pracownika nie, bo pola są zablokowane w trakcie żądania. Dotyczy np. strony otwartej przez północ.
- **Fix**: Przenieść fokus po zdjęciu blokady pól.
- **Decision**: FIXED (Fix now)
