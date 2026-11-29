# Poprawki po przeglądzie implementacji (2026-11-29)

Źródło: `reviews/impl-review.md` (werdykt APPROVED). Wszystkie pięć ustaleń naprawione.

- **F1**: wykrywanie nakładania porównuje tylko sąsiadów po dacie początkowej (`overlapFlags` w `src/lib/services/my-schedule.ts`). Poprawność opiera się na stałej długości grafiku (7 dni): gdyby okres kiedyś mógł mieć inną długość, ta funkcja musi się zmienić.
- **F2**: w `deploy-plan.md` usunięcie testowego grafiku poprzedza osobne uruchomienie `select`.
- **F3**: `CLAUDE.md` mówi, że osoba usunięta z poprawionego grafiku widzi stare zmiany bez uwagi, i jak to obejść. Prawdziwe rozwiązanie to wersje (S-12).
- **F4**: odstępstwo od planu (faza 4 wskazywała `src/pages/index.astro`): przekierowanie z `/` robi `src/middleware.ts`, a `index.astro` jest taki jak przed S-11.
- **F5**: nowe kroki smoke `myEmptyScheduleSteps` (link na `/dashboard`, oba puste widoki).

Nie zgłoszone jako ustalenie, do wiedzy: zmiana kończąca się dokładnie o 00:00 w ostatnim dniu liczy się jak „następnego dnia” (tak jak w całej aplikacji), więc tydzień zostaje w widoku bieżącym o dzień dłużej.

Weryfikacja po poprawkach: `npm test` 2260, `lint`, `astro check`, `build`, `npm run smoke` 1162 kroków; test łańcucha nakładania czerwienieje na zepsutym kodzie.
