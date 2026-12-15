# Kompletna macierz dostępu — Plan Brief

> Full plan: `context/changes/testing-access-matrix/plan.md`
> Research: `context/changes/testing-access-matrix/research.md`

## What & Why

Budujemy test, który dowodzi, że każda rola dostaje dokładnie to, co powinna, i że nowa trasa lub obiekt bazy bez zadeklarowanego dostępu nie przejdzie (etap 3 planu testów, ryzyko #4). Przy okazji zamykamy potwierdzone obejście bramki: anonim uruchamia dziś trasy planisty, wpisując w adresie np. `..%5C..%5Cauth%5Csignin`.

## Starting Point

Oczekiwania dostępu to ręczne listy w `access.test.ts` i kroki smoke testu, więc nowy obiekt niczego nie wywraca. Baza jest dziś zamknięta, ale lokalne uprawnienia domyślne otwierają każdą nową tabelę i funkcję. Obejście bramki nie daje dziś dostępu do danych.

## Desired End State

Zakodowane adresy dostają tę samą odmowę co zwykłe. `npm test` czerwienieje na niezadeklarowanej trasie, a `npm run test:access` (lokalnie i w CI) na niezadeklarowanym obiekcie bazy, zmienionej polityce, nowej kolumnie czytanej przez pracownika i każdej komórce zachowującej się inaczej, niż zapisano.

## Key Decisions Made

| Decision                | Choice                                 | Why (1 sentence)                                     | Source   |
| ----------------------- | -------------------------------------- | ---------------------------------------------------- | -------- |
| Obejście bramki         | Naprawa w tej zmianie, z testem        | To wprost ryzyko #4                                  | Research |
| Po czym decyduje bramka | Surowa ścieżka żądania                 | `routePattern` zepsułby stronę błędu                 | Plan     |
| Trasa zaproszenia       | Własna kontrola roli                   | Jedyna omija RLS kluczem service-role                | Plan     |
| Sondy tras              | Każda trasa × metoda × rola przez HTTP | Test jednostkowy nie wykryłby obejścia               | Plan     |
| Sondy bazy              | Wszystkie komórki z deklaracji         | Inaczej pokryte jest tylko to, o czym ktoś pamiętał  | Research |
| Polityki RLS            | Pełna treść warunków w deklaracji      | Łapie poszerzenie, którego dane testowe nie wywołują | Plan     |
| Kolumny                 | Deklarowane tam, gdzie czyta pracownik | Nową kolumnę widzi od razu                           | Research |
| Funkcje triggerowe      | Zadeklarowane jako niewywoływalne      | Bez migracji na produkcji                            | Research |
| Piąty aktor             | Pracownik bez powiązanego wiersza      | Smoke go nie sprawdza                                | Plan     |
| CI                      | Osobny job `access`                    | Smoke zużywa prawie cały limit logowań               | Plan     |

## Scope

**In scope:** poprawka middleware i trasy zaproszenia; deklaracje tras i bazy; `npm run test:access`; job CI; `test-plan.md` §6 i `CLAUDE.md`.

**Out of scope:** migracje i zmiany grantów lub polityk; ustawienia hostowanego projektu; usuwanie kroków smoke; uprawnienia `service_role`; UI.

## Architecture / Approach

Deklaracja tras (`src/lib/testing/access-routes.ts`) zasila test kompletności w `npm test` i sondy HTTP na zbudowanej aplikacji. Deklaracja bazy (`tests/access/`) jest porównywana z katalogiem czytanym przez `supabase db query --local` i zasila sondy PostgREST z tokenami ról. Oczekiwania pochodzą z dokumentów, a czerwona komórka to znalezisko dla autora, nie powód do zmiany deklaracji.

## Phases at a Glance

| Phase                | What it delivers                              | Key risk                                          |
| -------------------- | --------------------------------------------- | ------------------------------------------------- |
| 1. Bramka            | Zamknięte obejście, rola w trasie zaproszenia | Surowa ścieżka zaostrza nietypowe adresy          |
| 2. Deklaracja tras   | Test kompletności w `npm test`                | Trasa lub eksport w nietypowym zapisie            |
| 3. Sondy HTTP        | `npm run test:access` dla tras                | Serwer i sesje: procesy na Windows, limit logowań |
| 4. Katalog bazy      | Kompletność obiektów, grantów i polityk       | Różna postać warunków lokalnie i w CI             |
| 5. Sondy bazy        | Zachowanie każdej komórki                     | Najwięcej pracy: dane i przepisy zapisów          |
| 6. CI i dokumentacja | Bramka w CI i przepis §6.4                    | Pierwszy przebieg na świeżej bazie CI             |

**Prerequisites:** lokalny Supabase (Docker) i jego trzy zmienne w środowisku.
**Estimated effort:** 6 faz, każda z osobnym commitem; bez migracji.

## Open Risks & Assumptions

- Sondy mogą wykryć rzeczywistą lukę w bazie; wtedy implementacja zatrzymuje się na decyzję autora, a poprawka może wymagać migracji.
- `supabase db query` nie był jeszcze uruchamiany w CI (ta sama wersja CLI 2.117.0).
- Test opisuje bazę z migracji, nie hostowaną: tam domyślne uprawnienia mogą być inne.
- Zachowania obejścia na Cloudflare nie sprawdzono przed poprawką.

## Success Criteria (Summary)

- Anonim i role bez dostępu nie uruchomią trasy planisty żadnym zapisem adresu.
- Dodanie trasy, tabeli, funkcji lub polityki bez deklaracji czerwieni CI.
- Przepis w §6.4 wystarcza, żeby zadeklarować nowy obiekt.
