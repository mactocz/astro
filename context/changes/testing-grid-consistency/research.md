---
date: 2026-12-07T09:17:28+01:00
researcher: Claude Code
git_commit: a6fdbc89f78049db2db65381e11bbff2f46d24bd
branch: master
repository: mactocz/astro
topic: "Spójność siatki obsadzania z bazą (etap 1 planu testów, ryzyko #1)"
tags: [research, testing, e2e, playwright, assignment-grid, useAssignments, approval, save_schedule]
status: complete
last_updated: 2026-12-07
last_updated_by: Claude Code
---

# Research: Spójność siatki obsadzania z bazą (etap 1, ryzyko #1)

**Date**: 2026-12-07T09:17:28+01:00
**Researcher**: Claude Code
**Git Commit**: a6fdbc89f78049db2db65381e11bbff2f46d24bd
**Branch**: master (kod produktu bez zmian lokalnych; niezatwierdzone są tylko `context/foundation/test-plan.md` i folder tej zmiany)
**Repository**: mactocz/astro

## Research Question

Ugruntować etap 1 z `context/foundation/test-plan.md`. Ryzyko #1: siatka pokazuje co innego niż baza, więc po odrzuconym, zerwanym lub równoległym zapisie planista zatwierdza coś, czego nie widzi, albo traci ręczny wpis. Dla ryzyka: wskazać rzeczywistą ścieżkę awarii w kodzie, zweryfikować wytyczne z planu, znaleźć istniejące testy i najtańszą warstwę testu.

## Summary

Wszystko poniżej pochodzi z odczytu kodu. Testów, builda ani serwera nie uruchamiano.

| Co ma być dowiedzione (plan testów)              | Werdykt dla obecnego kodu                                                                                                   |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Zatwierdzenie niewidzianego stanu jest odrzucane | **Spełnione** na ścieżce przez aplikację: porównanie w trasie (`src/lib/shown-schedule.ts:37`) i drugie w SQL pod blokadami |
| Ekran nie udaje, że coś (nie) zostało zapisane   | **Niespełnione** dla kliknięcia w siatce i dla zatwierdzenia, gdy odpowiedź ginie albo przychodzi 5xx po zapisie            |
| Ręczny wpis nie znika bez potwierdzenia          | **Niespełnione** przy dwóch kartach: potwierdzenie usunięcia przy zapisie grafiku to goła flaga `confirmRemoval`            |

Najważniejsze ustalenia:

1. Po zerwanej odpowiedzi kliknięcie jest cofane z komunikatem „Nie udało się zapisać przypisania”, choć baza może je mieć (`src/components/hooks/useAssignments.ts:99-120`). Generator w tej samej sytuacji mówi „Nie wiadomo” i prosi o odświeżenie (`src/components/hooks/useGeneration.ts:45-47`).
2. Udane kliknięcie kasuje komunikat o błędzie innego kliknięcia (`useAssignments.ts:115-116`).
3. Przypisania dodane w drugiej karcie między pytaniem „usunąć N przypisań?” a potwierdzeniem są usuwane razem z resztą.
4. Zachowania w przeglądarce nie sprawdza żaden test: brak plików `src/components/**/*.test.*`, a `package.json` nie ma Playwrighta, jsdom ani testing-library.

Test napisany dosłownie według planu testów nie przejdzie dziś w scenariuszach T2, T4 i T6 (niżej), a w T1 w części o komunikacie. `/10x-plan` musi więc dostać decyzje: poprawić produkt czy przyjąć ryzyko (Open Questions).

## Detailed Findings

### Kliknięcie zmiany w siatce

- Widok zmienia się przed odpowiedzią; wciśnięty przycisk wysyła `DELETE`, pozostały `POST` (`useAssignments.ts:87-105`). Drugie kliknięcie tego samego klucza w locie jest pomijane (`:89-91`).
- Status inny niż 200 oraz wyjątek `fetch` cofają ten jeden wpis (`:106-119`). Hook nie ma flagi „odśwież”, tylko tekst błędu (`:70`, `:131`).
- Zapis mógł jednak dojść do bazy w dwóch sytuacjach: zginęła odpowiedź do przeglądarki albo odpowiedź PostgREST po commicie, po której trasa odpowiada 500 (`src/pages/api/schedules/[id]/assignments.ts:41-54`; drugi przypadek wywnioskowany, nieodtworzony).
- Rozjazd trwa do odświeżenia. Ponowienie tego samego kliknięcia wyrównuje stan, bo `POST` i `DELETE` są idempotentne (`src/lib/assignments.ts:136-142`, `:202-216`). Zatwierdzenie i generowanie z takiej siatki dostają 409 `schedule_changed`.
- Sukces dowolnego kliknięcia robi `setError(null)` (`useAssignments.ts:115-116`). Gdy dwa kliknięcia są w locie i najpierw wróci błąd, a potem sukces, zostaje cofnięty wpis bez komunikatu. Komunikat nie nazywa osoby ani dnia (`:17`) i stoi nad tabelą (`src/components/schedules/AssignmentGrid.tsx:275`).
- Siatka jest zablokowana podczas zatwierdzania i generowania (`AssignmentGrid.tsx:207`, `:343-346`), a zatwierdzenie jest wyłączone przy kliknięciu w locie (`:461`, `src/components/schedules/ApprovalSection.tsx:44`).
- Wyjście ze strony w trakcie zapisu: w `src/` nie ma `beforeunload`, `pagehide` ani `keepalive` (jedyne trafienie to `pageshow` w `useSignInForm.ts:45`). Czy wpis wtedy ginie, nie sprawdzono (hipoteza).

### Zatwierdzanie

- Przeglądarka wysyła `confirmedKeys`, `basis` i listę z siatki (`ApprovalSection.tsx:105-109`).
- Trasa czyta dane ponownie i porównuje: skrót SHA-256 z datą startu, obsadą, składem, użytymi zmianami (nazwa i godziny), osobami (nazwa i etat) i nieobecnościami (`src/lib/services/approval.ts:108-125`, `:235-258`) oraz zbiór trójek dzień, zmiana, osoba (`:127-135`). Różnica daje 409 `schedule_changed`.
- Funkcja SQL blokuje wiersz grafiku i cztery tabele, po czym porównuje zbiory jeszcze raz, błąd `PT412` (`supabase/migrations/20261127084657_schedule_approval.sql:269-425`). Dla danych objętych oceną nie znaleziono okna między odczytami trasy a blokadą.
- Poza porównaniem są: etykieta grafiku, `source` wpisów i teksty panelu wersji. Żadne z nich nie wchodzi do oceny reguł.
- Zerwana odpowiedź albo 500: „Nie udało się zatwierdzić grafiku. Spróbuj ponownie.”, bez prośby o odświeżenie (`src/components/hooks/useApproval.ts:71-79`), choć grafik mógł zostać zatwierdzony i pracownicy już go widzą. Prawda wychodzi przy następnej akcji: kliknięcie dostaje 409 `schedule_approved`, ponowne zatwierdzenie przeładowuje stronę (`useApproval.ts:62-66`).

### Generowanie i „Usuń wygenerowane”

- 5xx i zerwana odpowiedź żądają odświeżenia (`useGeneration.ts:45-47`, `:154-157`, `:179-181`). Ta prośba wyłącza przyciski generowania (`src/components/schedules/GenerationSection.tsx:53-54`), ale nie siatkę ani zatwierdzanie (`ApprovalSection.tsx:54` patrzy tylko na błąd zatwierdzania).
- `POST …/generated` sprawdza aktualność, a potem zapisuje osobnym `upsert` bez blokady (`src/pages/api/schedules/[id]/generated.ts:58-62`). Zmiana między jednym a drugim nie zostanie wykryta (wąskie okno, nieodtworzone).
- `DELETE …/generated` nie sprawdza aktualności i usuwa wszystkie wpisy `generated`, jakie są w bazie (`generated.ts:82-96`, `src/lib/assignments.ts:175-179`). Przeglądarka porównuje tylko liczbę (`useGeneration.ts:169-175`), więc inny zestaw tej samej wielkości przejdzie bez komunikatu.

### Którędy znika ręczny wpis

1. **Potwierdzenie usunięcia przy zapisie grafiku (najmocniejsza ścieżka).** Serwer odpowiada 409 z liczbą, formularz ponawia to samo ciało z `confirmRemoval: true` (`src/components/hooks/useScheduleForm.ts:235`, `:313-317`; `src/pages/api/schedules/[id].ts:12-14`). SQL przy fladze `true` nie porównuje liczby (`…schedule_approval.sql:198`) i usuwa wszystko, co w tej chwili wisi na usuwanych komórkach i osobach (`:204-218`). Odpowiedź 200 nie podaje liczby.
2. **Liczenie i kasowanie to osobne instrukcje** (`…schedule_approval.sql:180-195` i `:204-218`), a funkcja nie blokuje `schedule_assignments`. Wpis zatwierdzony w tej luce zniknie także bez potwierdzenia. Wniosek z semantyki PostgreSQL, nieodtworzony, okno bardzo wąskie.
3. **Kliknięcie z nieaktualnego widoku zostaje `generated`** (`assignments.ts:136-138`) i później znika z „Usuń wygenerowane”. Ryzyko przyjęte (S-09 F3, §7 planu testów). Da się je wywołać także w jednej karcie, ignorując prośbę o odświeżenie po generowaniu, bo siatka pozostaje klikalna.
4. Odrzucenie szkicu wersji usuwa też wpisy dodane w innej karcie, ale po potwierdzeniu odrzucenia całego szkicu (`supabase/migrations/20261129120000_schedule_versions.sql:139-174`). Zmiana daty startu wersji 1 nie usuwa wpisów, tylko przesuwa je na inne daty; ostrzega o tym notka liczona z chwili załadowania formularza (`useScheduleForm.ts:324-326`).

### Co jest już pokryte (nie powielać)

- Smoke, po stronie serwera (`scripts/smoke.mjs`; numery z odczytu fragmentów): nieaktualne zatwierdzenie 409 (`:6113-6125`), idempotencja i kody tras przypisań (`:11782-11937`), zapis usuwający przypisania z potwierdzeniem i bez, w przypadku sekwencyjnym (`:11938-12018`), blokada po zatwierdzeniu (`:6201-6241`), trasy `/generated` (`:6516-6625`).
- Unit: `approval.test.ts` (`approvalBasis` `:243-296`, `sameAssignments` `:298-312`), `assignment.test.ts:290-344` (wpisy siatki, powrót `source` po cofnięciu), `schedule.test.ts:898-925` (`classifySaveFailure`).
- Przeglądarka: brak testów automatycznych. W przeszukanych artefaktach nie ma też zapisu ręcznej próby „odpowiedź zginęła po zapisie”.

### Infrastruktura testów

**Unit.** Vitest działa w workerd i bierze tylko `src/**/*.test.ts` (`vitest.config.ts:17`), bez DOM. Test hooków wymagałby jsdom, testing-library i drugiego projektu Vitest. Taniej i zgodnie z konwencją: przenieść do `src/lib/services/` mapowanie odpowiedzi na komunikat i flagę (`useAssignments.ts:32-49`, `useGeneration.ts:44-64`, `useApproval.ts:62-75`) oraz ewentualnie przejście stanu po odpowiedzi. Kolejność zdarzeń Reacta i blokady między sekcjami zostają dla e2e.

**e2e.**

- Serwer: `npm run build`, potem `npm run preview` na porcie 4321. Przewodnik Astro pokazuje `webServer` z `npm run preview` (https://docs.astro.build/en/guides/testing/).
- **Uwaga na bazę.** `.env`, `.dev.vars` i `dist/server/.dev.vars` w głównym checkoucie wskazują dziś na hosta innego niż lokalny (sprawdzony sam host, bez wartości). Preview czyta kopię w `dist/server/`, więc zabezpieczenie musi sprawdzać `SUPABASE_URL`, `BASE_URL` i ten plik, a build powinien powstać z lokalnym `.dev.vars` (np. w worktree).
- Wstrzykiwanie błędów: `page.route`. `route.fetch()` + `route.fulfill({ status: 500 })` jest udokumentowane („zapisane, ale 5xx”). `route.fetch()` + `route.abort()` („zapisane, odpowiedź zginęła”) dokumentacja pomija, więc trzeba to najpierw sprawdzić próbą (https://playwright.dev/docs/api/class-route). `scripts/failing-supabase-proxy.mjs` się nie nadaje: psuje wszystkie `/rest/v1/*`, więc strona się nie załaduje.
- Wyspa ma `client:load` (`src/pages/schedules/[id]/assign.astro:305`): przed kliknięciem czekać na hydratację. Selektory: `aria-label`, `aria-pressed`, `aria-busy` (`AssignmentGrid.tsx:332-338`).
- Dane: helperów ze `smoke.mjs` nie da się zaimportować (brak eksportów, plik wykonuje się przy imporcie); wzorce do przepisania w TS to `:103-121` (blokada na nielokalną bazę), `:169-190` (konta), `:264-308` (token, RPC, tabele), `:14147-14210` (sprzątanie). Własny prefiks, inny niż `Smoke-`/`smoke-`, bo smoke usuwa konta `smoke-*@example.com`. Lokalnej bazy nie resetować (są w niej dane autora).
- Konfiguracja: `testDir: "e2e"` (domyślny wzorzec Playwrighta złapałby testy z `src/`), wpisy w `.gitignore` na raporty i stan sesji, `astro check` i ESLint obejmą nowy folder (`tsconfig.json:3-4`). Logowanie raz i stan sesji do ponownego użycia (`supabase/config.toml:205`, 30 logowań na 5 minut).
- Pod agentem `astro preview` odłącza się w tło; `ASTRO_PREVIEW_BACKGROUND=1` ma to wyłączać (z kodu w `node_modules`, nieuruchomione).
- CI: e2e zostaje lokalne do etapu 4 (`test-plan.md` §5).

### Weryfikacja wytycznych z planu testów

| Wytyczna                                                              | Ocena                                                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Podważyć „cofnięcie po błędzie wyrównuje ekran z bazą”                | Słusznie: dla zerwanej odpowiedzi i 5xx po zapisie jest to nieprawda                                                                                      |
| e2e z przerywanymi żądaniami, unit gdzie da się wydzielić             | Potwierdzone, z poprawką: przypadek `confirmRemoval` jest tańszy na poziomie HTTP, bez przeglądarki                                                       |
| Równoległy zapis                                                      | Synchronizacji kart nie ma z założenia (plan S-04); testować odmowę, nie synchronizację                                                                   |
| Antywzorzec „asercja na ekranie bez bazy”                             | Utrzymać; po zerwanej odpowiedzi ekran ma prawo różnić się do odświeżenia, chyba że produkt się zmieni                                                    |
| Dowód: przeglądy schedule-approval (F1), schedule-generation (F1, F3) | Potwierdzony, gdy chodzi o `reviews/impl-review.md`. F1 zatwierdzania naprawione; F1 generowania naprawione tylko dla generowania i usuwania; F3 przyjęte |
| Hot-spot `src/components/hooks/`, 0 testów                            | „0 testów” potwierdzone; część ryzyka leży jednak poza hookami (`save_schedule` i `PUT` grafiku)                                                          |

### Scenariusze dla planu

Kolumna „Dziś” to przewidywanie z odczytu kodu.

| ID  | Scenariusz i dowód                                                                                                       | Warstwa         | Pokrycie dziś      | Dziś                              |
| --- | ------------------------------------------------------------------------------------------------------------------------ | --------------- | ------------------ | --------------------------------- |
| T1  | Odpowiedź na kliknięcie ginie po zapisie (`POST` i `DELETE`): zatwierdzenie odrzucone; po odświeżeniu siatka równa bazie | e2e             | tylko serwer       | przejdzie; wymóg „nie udawaj” nie |
| T2  | Dwa kliknięcia w locie, pierwsze kończy się błędem, drugie sukcesem: błąd zostaje widoczny                               | e2e albo unit   | brak               | nie przejdzie                     |
| T3  | Druga karta zmienia przypisanie: zatwierdzenie i generowanie w pierwszej odrzucone z prośbą o odświeżenie                | e2e             | tylko serwer       | przejdzie                         |
| T4  | Przypisanie dodane między 409 a potwierdzeniem nie ginie                                                                 | integracja HTTP | tylko sekwencyjnie | nie przejdzie                     |
| T5  | Generowanie z utraconą odpowiedzią: „nie wiadomo”, przyciski generowania wyłączone                                       | e2e             | brak               | przejdzie                         |
| T6  | Zatwierdzenie z utraconą odpowiedzią: ekran nie twierdzi, że nie zatwierdzono                                            | e2e albo unit   | brak               | nie przejdzie                     |
| T7  | Zatwierdzenie wyłączone przy kliknięciu w locie; siatka zablokowana przy zatwierdzaniu i generowaniu                     | e2e             | brak               | przejdzie                         |

Rekomendacja według zasady koszt × sygnał: trzon etapu to T1–T3 w e2e, T4 przez HTTP i testy jednostkowe mapowania odpowiedzi (T6). T5 i T7 dopiero, gdy infrastruktura e2e okaże się tania.

## Code References

- `src/components/hooks/useAssignments.ts:87-121` – kliknięcie, cofnięcie, kasowanie błędu
- `src/components/hooks/useApproval.ts:47-83` – odpowiedzi zatwierdzenia
- `src/components/hooks/useGeneration.ts:44-64`, `:122-182` – „nie wiadomo” i porównanie liczby
- `src/components/hooks/useScheduleForm.ts:224-318` – potwierdzenie usunięcia przypisań
- `src/components/schedules/AssignmentGrid.tsx:191-251`, `:322-366` – blokady i przyciski
- `src/lib/shown-schedule.ts:21-40` – wspólne sprawdzenie aktualności strony
- `src/lib/services/approval.ts:108-135` – skrót i porównanie przypisań
- `src/lib/assignments.ts:129-217` – zapisy do `schedule_assignments`
- `supabase/migrations/20261127084657_schedule_approval.sql:142-235` – `save_schedule`

## Architecture Insights

- Aktualność strony sprawdza się dopiero przy akcjach „hurtowych” (zatwierdzenie, zapis propozycji). Pojedyncze kliknięcie nie ma warunku wstępnego ani numeru wersji, więc strona nie dowiaduje się z niego niczego o cudzych zmianach.
- W czterech sprawdzonych hookach są trzy różne reakcje na brak odpowiedzi: generator odróżnia „nie zapisano” od „nie wiadomo”, formularz nowego grafiku blokuje zapis po braku odpowiedzi (`useScheduleForm.ts:156-159`), a siatka i zatwierdzanie traktują brak odpowiedzi jak odmowę.

## Historical Context (from prior changes)

- `context/archive/2026-11-24-manual-shift-assignment/plan.md:44`, `:56`, `:63`, `:306` – optymistyczny zapis z cofnięciem tylko tego wpisu, idempotentne trasy, brak synchronizacji kart. Zgodne z kodem. Ta zmiana nie ma przeglądu implementacji.
- `context/archive/2026-11-26-schedule-approval/reviews/impl-review.md:26` (F1) – zatwierdzenie mogło objąć niewidziane dane; naprawione (`shown-schedule.ts`). Plan tej zmiany (`plan.md:226`) świadomie zostawił „spróbuj ponownie” po błędzie sieci.
- `context/archive/2026-11-27-schedule-generation/reviews/impl-review.md:31-39` (F1), `:51-68` (F3), `:70-78` (F4) – odpowiednio: naprawione dla generowania i usuwania, przyjęte, naprawione porównaniem liczby; F1 i F4 opisane jako niesprawdzone w przeglądarce.
- `context/archive/2026-11-25-live-rule-violations/reviews/impl-review.md:137` (F10) – brak automatycznego testu przeliczania i cofania w przeglądarce, znane ograniczenie.
- `context/archive/2026-11-05-weekly-schedule-draft/reviews/impl-review.md:114` (F8) – utracona odpowiedź przy tworzeniu grafiku, naprawione.
- `context/archive/2026-11-29-schedule-new-version/reviews/plan-review.md:27` (F1) – odrzucenie szkicu kontra zatwierdzenie, naprawione blokadą wiersza, sprawdzone ręcznie.

Ryzyka przyjęte, których testy nie powinny podważać: skrócona lista wskazań przy bezpośrednim wywołaniu bazy, potwierdzanie ostrzeżeń kluczami, kliknięcie z nieaktualnego widoku zostające `generated`, ponad 1000 przypisań w grafiku, brak liczenia reguł przy zapisie propozycji, bezpośrednie kasowanie przez PostgREST, „ostatni zapis wygrywa”, usuwanie przez „Usuń wygenerowane” wpisów skopiowanych do szkicu wersji. §7 planu testów wymienia tylko część z nich.

## Related Research

Nie dotyczy: wcześniejsze `research.md` dotyczą widoków UI, nie spójności zapisu.

## Open Questions

Decyzje autora przed `/10x-plan` albo w jego trakcie:

1. Czy po 5xx i zerwanej odpowiedzi kliknięcie i zatwierdzenie mają mówić „nie wiadomo, czy się zapisało” i prosić o odświeżenie? **Rekomendacja: tak**, to mała zmiana według wzorca z generatora (S-09 F1). Dla zatwierdzenia odwraca decyzję z planu S-08.
2. Czy komunikat o nieudanym kliknięciu może znikać po innym udanym? **Rekomendacja: nie.**
3. `confirmRemoval`: związać potwierdzenie z liczbą pokazaną planiście czy przyjąć ryzyko i dopisać do §7? **Rekomendacja: związać**, w osobnym etapie planu; wymaga migracji `save_schedule` i `npx supabase db push` przed wdrożeniem. Sama liczba nie wykryje podmiany zestawu tej samej wielkości ani luki z punktu 2 w „Którędy znika ręczny wpis”.

Niesprawdzone (do próby w implementacji): `route.abort()` po `route.fetch()`; czekanie na hydratację wyspy; czy zmienne z `webServer.env` mogą nadpisać `dist/server/.dev.vars`; wyjście ze strony w trakcie zapisu; oba wyścigi (zapis propozycji, liczenie i kasowanie w `save_schedule`).
