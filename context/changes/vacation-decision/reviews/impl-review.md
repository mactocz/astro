<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Vacation decision

- **Plan**: `context/changes/vacation-decision/plan.md`
- **Scope**: Phases 1–3 of 4
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-03
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 5 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Evidence

- Kryteria automatyczne uruchomione na `7a75f71`: `npx supabase migration up --local` (nic do nałożenia), `npm test` (2562), `npm run lint`, `npx astro check` (0 błędów), `npm run build`, `npm run smoke` (1630 PASS, 0 FAIL).
- Kryteria ręczne 1.6, 2.5–2.7 i 3.5–3.6 potwierdził autor.
- Dwaj recenzenci tylko czytali kod. Bez rozjazdów krytycznych i ostrzeżeń, bez rzeczy z „What We're NOT Doing”. Autoryzacja, RLS, wyzwalacze i współbieżność decyzji bez uwag (współbieżność z lektury kodu, nie uruchomiona).
- `CLAUDE.md` opisuje jeszcze stan sprzed zmiany; obejmuje to faza 4, więc nie jest to ustalenie tego przeglądu.
- Po poprawkach F1–F5 (triage 2026-12-03, autor: popraw wszystkie pięć): `npm test` (2564), `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke` (1636 PASS, 0 FAIL). Test przesunięcia dat z F1 czerwony przy celowo zepsutym obliczeniu.

## Findings

### F1 — Czas CPU podglądu rośnie z iloczynem zmian i nieobecności

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Safety & Quality
- **Location**: `src/lib/services/vacation-impact.ts:100`
- **Detail**: Dla każdej kolidującej zmiany `absenceInterval` jest liczone od nowa dla zatwierdzonych nieobecności wszystkich osób, choć potrzebne są tylko osoby z komórki. Przy urlopie na 1–2 tygodnie koszt jest pomijalny; przy kilkumiesięcznym wniosku recenzent szacuje dziesiątki ms przy limicie 10 ms (nie zmierzone). Przekroczenia nie złapie `try`, więc nie wyrenderuje się strona z jedynymi przyciskami decyzji.
- **Fix**: Raz na grafik zbudować przedziały nieobecności według osoby i w komórce sprawdzać tylko pozostałych przypisanych.
- **Decision**: FIXED (przedziały zatwierdzonych nieobecności budowane raz na całe wyliczenie, według osoby; nowy test dla grafików sprzed i po początku wniosku)

### F2 — Wygasła sesja daje przy decyzji ogólny komunikat

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Pattern Consistency
- **Location**: `src/components/hooks/useLeaveDecision.ts:10`
- **Detail**: Odpowiedź 401 lub 403 daje „Nie udało się zapisać decyzji…”. Pozostałe hooki mówią wtedy „Sesja wygasła lub brak uprawnień. Zaloguj się ponownie.”. Kod jest zgodny z planem („Inne i brak odpowiedzi”), niespójny z resztą aplikacji.
- **Fix**: Dodać gałąź na 401 i 403 z tym komunikatem i dopisać ją do planu.
- **Decision**: FIXED (gałąź dodana i dopisana do planu; bez testu automatycznego, bo wyspy React ich nie mają)

### F3 — Teksty brzegowe sekcji „Wpływ na grafik”

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Plan Adherence
- **Location**: `src/pages/absences/[id].astro:101-107`
- **Detail**: (a) Limit 30 obejmuje grafiki z jakimkolwiek przypisaniem osoby, więc „pokazano pierwsze 30” może stać przy mniejszej liczbie grup albo przy żadnej. (b) Przy zaakceptowanym wniosku uwaga o błędzie sprawdzenia nie ma słów „aby zaakceptować wniosek”; plan tego wariantu nie opisuje.
- **Fix**: Zmienić na „Nie sprawdzono wszystkich grafików: sprawdzono pierwsze 30.” i dopisać oba warianty do planu.
- **Decision**: FIXED (nowy tekst; oba warianty i ukrycie zdania o braku kolizji po obcięciu dopisane do planu; stanu obcięcia i błędu smoke nadal nie obejmuje)

### F4 — Dwa przypadki bez kroku smoke

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Success Criteria
- **Location**: `scripts/smoke.mjs`, `src/pages/absences/[id].astro:85`
- **Detail**: Żaden krok nie oczekuje „Część dni tego wniosku już minęła.” (jest test jednostkowy) ani dopisku „, wersja N” w sekcji wpływu (tekst powstaje w `.astro`). Plan ich nie obiecywał.
- **Fix**: Dodać dwa kroki smoke.
- **Decision**: FIXED (oba przypadki objęte: sześć nowych kroków z przygotowaniem i sprzątaniem)

### F5 — Obcięcie odczytu własnych nieobecności wykrywa tylko limit 501

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Safety & Quality
- **Location**: `src/lib/absences.ts:141-150`, `src/pages/my-schedule.astro:46`
- **Detail**: `listAbsencesPage` nie prosi o dokładną liczbę. Gdyby hostowany projekt miał `max_rows` mniejsze niż liczba nieobecności jednej osoby, odpowiedź byłaby ucięta bez uwagi. Baza sortuje od najnowszych, więc odpadłyby najstarsze; to istniejący wzorzec także dla `/my-absences` i `/absences`.
- **Fix**: Przyjąć ryzyko (domyślne `max_rows` to 1000) albo dodać dokładną liczbę do tego odczytu.
- **Decision**: FIXED (`listAbsencesPage` prosi o dokładną liczbę, więc obcięcie widać także przy niższym `max_rows`; uwaga na `/absences` i `/my-absences` podaje liczbę pokazanych wpisów; nowy test)
