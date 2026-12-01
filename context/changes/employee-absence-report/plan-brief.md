# Employee absence report — Plan Brief

> Full plan: `context/changes/employee-absence-report/plan.md`

## What & Why

Wycinek S-13 (FR-004, FR-005, FR-014): pracownik sam zgłasza nieobecność inną niż urlop, bez akceptacji planisty, i widzi wszystkie swoje nieobecności, a planista widzi zgłoszenia pracowników, żeby nic się nie dublowało. To pierwszy zapis do bazy tokenem pracownika, więc granice muszą trzymać w samej bazie.

## Starting Point

Nieobecności (S-07) wpisuje dziś tylko planista; tabela ma polityki RLS wyłącznie dla niego i nie wie, kto wpisał. Pracownik ma jedną stronę, „Mój grafik” (S-11), bez żadnych zapisów.

## Desired End State

Pracownik z telefonu otwiera „Moje nieobecności”, zgłasza L4 albo inną nieobecność od dziś, widzi ją obok wpisów planisty i może usunąć własne zgłoszenie. Wpis od razu liczy się w regułach, a planista widzi, kto go zgłosił i czy koliduje ze zmianą w zatwierdzonym grafiku.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Waga zgłoszenia | Od razu `approved` (krytyczne, obniża normę) | FR-005 nie wymaga akceptacji, a silnik reguł zostaje bez zmian. |
| Rodzaje | L4 i inna | To „inne niż urlop” przy istniejących rodzajach. |
| Nakładanie wpisów | Ostrzeżenie i potwierdzenie (każdy własny nieodrzucony wpis) | Nic uzasadnionego nie jest blokowane. |
| Poprawki pracownika | Tylko usunięcie własnych, bez edycji | Sam naprawia pomyłkę, a ścieżek zapisu jest mało. |
| Daty | Zgłoszenie i usunięcie tylko dla początku od dziś; koniec bez limitu | Pracownik nie zmienia tego, co już było. |
| Limit | 10 własnych zgłoszeń trwających lub przyszłych, w bazie | Odczyt dla reguł rzuca błąd przy 1000 wierszy. |
| Poprawka planisty | Przejmuje wpis (zmiana rodzaju lub dat) | Pracownik nie cofnie decyzji planisty. |
| Sygnał dla planisty | „Zgłoszona przez pracownika” na liście i w edycji | Spełnia FR-004 najmniejszą zmianą, bez poczty. |
| Zatwierdzone grafiki | Link na liście, tylko przy kolizji ze zmianą, dla grafików trwających i przyszłych | Pokazuje dokładnie to, co wymaga nowej wersji. |
| Ochrona danych | Polityki RLS i wyzwalacze, nie funkcja `security definer` | Jedna tabela bez pól ukrytych przed właścicielem. |
| Widok pracownika | Osobna strona `/my-absences`; ostatnie 12 miesięcy, trwające i przyszłe | „Mój grafik” zostaje bez wyspy React. |

## Scope

**In scope:** kolumna `reported_by`, polityki i wyzwalacze, trasa i strona pracownika, link z „Mój grafik”, oznaczenia i kolizja u planisty, testy, smoke, dokumentacja, wdrożenie.

**Out of scope:** urlopy i ich akceptacja (S-14, S-15), edycja przez pracownika, powiadomienia, limit daty końca, blokowanie duplikatów, ślad po usunięciach, nieobecności na „Mój grafik”, zmiany silnika reguł.

## Architecture / Approach

Baza trzyma granice (kto, jaki rodzaj, od kiedy, ile, czyje usunąć). Aplikacja dokłada ostrzeżenie o nakładaniu: `/api/my-absences` bierze osobę z sesji, a strona `/my-absences` renderuje listę na serwerze z małymi wyspami do formularza i usuwania. Kolizja z zatwierdzonym grafikiem to czysta funkcja na przypisaniach i godzinach z zatwierdzenia, czytanych istniejącymi funkcjami osobno dla każdego grafiku (najwyżej 15, inaczej uwaga „nie udało się sprawdzić”).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Baza i model | `reported_by`, polityki, limit, przejęcie, smoke izolacji | Błąd w polityce otwiera zapis do cudzych danych |
| 2. Zgłaszanie przez pracownika | Trasa, strona, ostrzeżenie, usuwanie | Kruche kroki smoke dla „Mój grafik” |
| 3. Źródło u planisty | Oznaczenie na liście i w edycji | Dokładne asercje o wierszach listy |
| 4. Kolizja z grafikiem (można odciąć) | Link do zatwierdzonego grafiku | Noce, koniec tygodnia, czas CPU |
| 5. Dokumentacja i wdrożenie | `CLAUDE.md`, `db push`, produkcja | Kolejność: migracja przed kodem |

**Prerequisites:** S-07 i S-11 (gotowe), lokalny Supabase i Docker, `npm ci` i lokalne `.dev.vars` w worktree, dostęp do hostowanego projektu.
**Estimated effort:** około 3–5 sesji; twardy termin projektu to 2026-12-06, a po tym wycinku zostają S-14 i S-15.

## Open Risks & Assumptions

- Zgłoszenie działa od razu, więc pomyłka lub nadużycie blokuje zatwierdzenie, dopóki planista nie usunie wpisu.
- Bez limitu daty końca jedno zgłoszenie może sięgać 2099 i zerować normę tej osoby we wszystkich szkicach.
- Zgłoszenia, które zaczęło się przed dzisiejszym dniem, pracownik sam nie usunie; L4 zgłaszane po fakcie wpisuje planista.
- Duplikaty po potwierdzeniu są możliwe.
- Usunięcie zgłoszenia nie zostawia śladu.

## Success Criteria (Summary)

- Pracownik zgłasza z telefonu nieobecność, która od razu działa w regułach, i widzi swoje wpisy oraz wpisy planisty.
- Planista rozpoznaje zgłoszenia pracowników i widzi, które wymagają nowej wersji grafiku.
- Pracownik nie odczyta ani nie zmieni niczego cudzego, także z pominięciem aplikacji (dowód w smoke).
