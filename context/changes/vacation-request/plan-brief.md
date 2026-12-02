# Vacation request — Plan Brief

> Full plan: `context/changes/vacation-request/plan.md`

## What & Why

Wycinek S-14 (FR-006, FR-014): pracownik składa wniosek o urlop i widzi jego status, a planista dowiaduje się o nim w aplikacji. Nierozstrzygnięty wniosek ma być w grafiku ostrzeżeniem; akceptacja i odrzucenie to S-15.

## Starting Point

Pracownik zgłasza dziś L4 i inną nieobecność (S-13), ale nie urlop. Tabela, silnik reguł i ostrzeżenie za status `requested` już istnieją, tylko żadna sesja nie może takiego wiersza utworzyć, a planista nie ma żadnego sygnału.

## Desired End State

Pracownik z telefonu wybiera „Urlop (wniosek)”, widzi go jako „Wnioskowana” i może wycofać. Planista widzi „Nierozpatrzone wnioski urlopowe: N” na panelu i liście nieobecności, przegląda wnioski i w razie potrzeby je usuwa.

## Key Decisions Made

| Decision            | Choice                                                            | Why (1 sentence)                                    |
| ------------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| Kanał powiadomienia | Licznik w aplikacji, bez e-maila                                  | Nie wymaga nowej usługi, sekretu ani domeny.        |
| Co liczy licznik    | Wszystkie nierozpatrzone, także z minionymi dniami                | Zaległy wniosek nie zginie.                         |
| Miejsce licznika    | Karta w panelu i lista nieobecności                               | Dodatkowy odczyt tylko na dwóch stronach.           |
| Planista a wniosek  | Może go tylko usunąć; baza odrzuca zmianę                         | Wniosek zostaje taki, jaki złożył pracownik.        |
| Limit               | 10 nierozstrzygniętych wniosków osobno od 10 zgłoszeń L4 i innych | Wnioski nie zablokują zgłoszenia choroby.           |
| Terminy             | Początek od dziś; wycofanie, dopóki pierwszy dzień nie minął      | Ta sama reguła co dla zgłoszeń.                     |
| Formularz           | Trzeci rodzaj w istniejącym formularzu                            | Jedna trasa i to samo ostrzeżenie o nakładaniu.     |
| Status `requested`  | Nadaje go wyzwalacz, bez grantu na kolumnę                        | Żaden klient nie zapisuje statusu.                  |
| Definicja wniosku   | `vacation` + `requested`, wszędzie ta sama                        | Licznik, blokada i usuwanie nie mogą się rozjechać. |
| Usuwanie po decyzji | Urlop usuwalny przez pracownika tylko jako wniosek                | Zabezpieczenie przed S-15.                          |

## Scope

**In scope:** migracja (status, polityki, limit, blokada edycji), trzeci rodzaj dla pracownika, licznik i widok wniosków, strona wniosku tylko do odczytu, testy, smoke, dokumentacja, wdrożenie.

**Out of scope:** akceptacja i odrzucenie (S-15), e-maile, ślad „obejrzane”, komentarz do wniosku, edycja wniosku, linki kolizji z zatwierdzonym grafikiem, blokowanie duplikatów, zmiany silnika reguł.

## Architecture / Approach

Ta sama tabela, formularz i trasa co w S-13. Baza trzyma granice (status, rodzaj, daty, limit, niezmienność wniosku), aplikacja dodaje trzeci rodzaj, a planiście licznik bez wierszy i filtr `?requests=1` na liście. Silnik reguł pozostaje bez zmian.

## Phases at a Glance

| Phase                       | What it delivers                                           | Key risk                                                     |
| --------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| 1. Baza i model             | Wyzwalacz, polityki, limit, blokada edycji, smoke izolacji | Błąd w polityce pozwoliłby pracownikowi przyznać sobie urlop |
| 2. Wniosek pracownika       | Trzeci rodzaj, status na liście                            | Dokładne asercje HTML w smoke                                |
| 3. Planista                 | Licznik, widok wniosków, strona wniosku                    | Licznik w smoke zależy od danych innych fikstur              |
| 4. Dokumentacja i wdrożenie | `CLAUDE.md`, `db push`, produkcja                          | Kolejność: migracja przed kodem                              |

**Prerequisites:** S-07 i S-11 (gotowe), lokalny Supabase i Docker, `npm ci` i lokalne `.dev.vars` w worktree, dostęp do hostowanego projektu.
**Estimated effort:** około 2–4 sesje; twardy termin projektu to 2026-12-06, a po tym wycinku zostaje S-15.

## Open Risks & Assumptions

- Do S-15 planista nie może zaakceptować wniosku; może sam wpisać urlop, a potem usunąć wniosek (strona wniosku to podpowiada).
- Licznik obejmuje też przeterminowane wnioski, których pracownik nie usunie; sprząta je planista.
- Usunięcie wniosku przez planistę nie zostawia śladu: pracownik widzi, że wniosek zniknął.
- Powiadomienie działa tylko, gdy planista otworzy panel albo listę.
- Podwójny wniosek na te same dni jest możliwy po potwierdzeniu.
- Wniosek na dni z zatwierdzonego grafiku nie jest przy nim nigdzie widoczny.
- Dla S-15: zapis statusu wymaga własnej migracji; urlop po decyzji nie liczy się już do limitu wniosków.

## Success Criteria (Summary)

- Pracownik składa i wycofuje wniosek o urlop i widzi jego status.
- Planista widzi, ile wniosków czeka, i każdy z nich w szkicu grafiku jako ostrzeżenie.
- Pracownik nie nada sobie zatwierdzonego urlopu, także z pominięciem aplikacji (dowód w smoke).
