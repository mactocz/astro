# Spójność siatki obsadzania z bazą — Plan Brief

> Full plan: `context/changes/testing-grid-consistency/plan.md`
> Research: `context/changes/testing-grid-consistency/research.md`

## What & Why

Etap 1 planu testów (ryzyko #1): planista nie zatwierdza ani nie traci tego, czego nie widzi w siatce. Same testy nie wystarczą, bo w trzech miejscach kod dziś tego nie spełnia, więc plan obejmuje też poprawki.

## Starting Point

Zatwierdzenie nieaktualnego widoku jest już odrzucane przez trasę i SQL. Po zerwanej odpowiedzi kliknięcie i zatwierdzenie mówią jednak „nie udało się”, udane kliknięcie kasuje błąd innego, a potwierdzenie usunięcia przypisań to sama flaga „tak”. Testów w przeglądarce nie ma.

## Desired End State

Po niepewnym wyniku strona sama pokazuje stan bazy, a gdy nie może, mówi „nie wiadomo” i nie pozwala zatwierdzać ani generować. Błąd kliknięcia zostaje na ekranie z osobą, dniem i zmianą. Potwierdzenie usunięcia dotyczy dokładnie tych przypisań, które serwer policzył. Cztery scenariusze e2e pilnują tego na lokalnej bazie.

## Key Decisions Made

| Decision                                | Choice                                                 | Why (1 sentence)                             | Source   |
| --------------------------------------- | ------------------------------------------------------ | -------------------------------------------- | -------- |
| Warstwy testów                          | e2e w przeglądarce, unit dla reguł, HTTP dla usuwania  | Najtańsza warstwa, która daje sygnał.        | Research |
| Niepewny wynik (zerwana odpowiedź, 5xx) | Samoczynne przeładowanie                               | Ekran od razu pokazuje stan bazy.            | Plan     |
| Gdy serwer nie odpowiada                | Najpierw sprawdzenie; inaczej „nie wiadomo” i przycisk | Bez strony błędu przeglądarki.               | Plan     |
| Notka po przeładowaniu                  | Brak                                                   | Wybór autora; mniej mechanizmu.              | Plan     |
| Blokady przy niepewnym wpisie           | Zatwierdzanie i generowanie; siatka działa             | Powtórzenie kliknięcia wyjaśnia wpis.        | Plan     |
| Błąd odrzuconego kliknięcia             | Zostaje do naprawy, z nazwą wpisu                      | Żaden błąd nie ginie.                        | Plan     |
| Potwierdzenie usunięcia                 | Odcisk dokładnego zestawu i blokada tabel              | Wykrywa też podmianę przy tej samej liczbie. | Plan     |
| Zakres e2e                              | Cztery scenariusze rdzenia                             | Pokrywa ryzyko i wszystkie poprawki.         | Plan     |
| Pozostałe wąskie luki                   | Przyjęte, wpis w §7                                    | Nieodtworzone i wąskie.                      | Plan     |

## Scope

**In scope:** Playwright i bezpieczne uruchamianie na lokalnej bazie; reakcja siatki i zatwierdzania na niepewny i odrzucony zapis; migracja `save_schedule`; testy unit, e2e i smoke; `CLAUDE.md` i plan testów.

**Out of scope:** zmiany w generatorze; testy blokad między sekcjami; wyścig w `POST …/generated`, porównanie liczby przy „Usuń wygenerowane”, wyjście ze strony w trakcie zapisu; komunikaty formularza grafiku; synchronizacja kart; e2e w CI.

## Architecture / Approach

Czysta funkcja klasyfikuje wynik zapisu (zapisane, odrzucone, niepewne), a nowy hook `useReconcile` obsługuje niepewne dla kliknięcia i zatwierdzenia. `save_schedule` pod blokadą tabel liczy odcisk usuwanych przypisań i wymaga go z powrotem. E2e buduje aplikację i przed startem przestawia kopię zmiennych w `dist/` na lokalny Supabase.

## Phases at a Glance

| Phase                                | What it delivers                                 | Key risk                                      |
| ------------------------------------ | ------------------------------------------------ | --------------------------------------------- |
| 1. Infrastruktura e2e i druga karta  | `npm run test:e2e` i pierwszy zielony scenariusz | Test trafiający w hostowaną bazę              |
| 2. Niepewne i odrzucone zapisy       | Poprawki siatki i zatwierdzania z testami        | Kolejność przeładowania i zapisów w locie     |
| 3. Potwierdzenie związane z zestawem | Migracja, formularz, smoke                       | Zakleszczenie przy złej kolejności blokad     |
| 4. Dokumentacja i plan testów        | `CLAUDE.md`, §6.3, §7                            | Przepis niewystarczający dla następnej zmiany |

**Prerequisites:** lokalny Supabase (działa), trzy zmienne z `supabase status -o env`, pobranie Chromium dla Playwrighta.
**Estimated effort:** około 3–4 sesji w 4 fazach.

## Open Risks & Assumptions

- `route.fetch()` z `route.abort()` nie jest udokumentowane; faza 1 to sprawdza i ma zamiennik.
- Migracja zmienia sygnaturę: między `db push` a wdrożeniem zapis grafiku się nie powiedzie.
- E2e przebudowuje `dist/`, więc własny preview trzeba na ten czas zatrzymać.
- Dwa wyścigi z badania opierają się na odczycie kodu, nie na odtworzeniu.

## Success Criteria (Summary)

- W siatce i przy zatwierdzaniu planista nie widzi „nie udało się” dla zapisu, który mógł dojść do bazy.
- Przypisanie dodane w drugiej karcie nie znika bez ponownego pytania.
- `npm run test:e2e` i `npm run smoke` przechodzą na lokalnym stacku.
