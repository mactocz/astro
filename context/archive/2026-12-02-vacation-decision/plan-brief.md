# Vacation decision — Plan Brief

> Full plan: `context/changes/vacation-decision/plan.md`

## What & Why

Wycinek S-15 (FR-007, US-01), ostatni w kamieniu milowym: planista akceptuje albo odrzuca wniosek urlopowy i przed decyzją widzi jego wpływ na grafik. Dopóki tego nie ma, wniosek może tylko czekać albo zniknąć.

## Starting Point

Pracownik składa wniosek (S-14), a reguły, norma i zatwierdzanie już rozumieją statusy „Zatwierdzona” i „Odrzucona”. Nie ma jedynie zapisu decyzji ani podglądu skutków; planista może wniosek tylko usunąć.

## Desired End State

Na stronie wniosku planista widzi kolidujące zmiany (szkice i zatwierdzone grafiki) z obsadą po zdjęciu tej osoby i innych nieobecnych, i klika „Zaakceptuj” lub „Odrzuć”. Wynik jest ostateczny i widoczny dla pracownika, a wniosku nie da się już zmienić ani usunąć. „Mój grafik” oznacza zmianę, która wypada w czasie zatwierdzonej nieobecności.

## Key Decisions Made

| Decision                  | Choice                                                                 | Why (1 sentence)                                                                   |
| ------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Wpływ na grafik           | Kolidujące zmiany w szkicach i zatwierdzonych, z obsadą po zdjęciu     | Widać kolizję i dziurę w obsadzie bez uruchamiania reguł.                          |
| Inni nieobecni w obsadzie | Zatwierdzona nieobecność innej osoby też ją zdejmuje                   | „Komplet” nie może znaczyć osoby, która nie przyjdzie.                             |
| Akceptacja przy kolizjach | Wolno po potwierdzeniu, przypisania zostają                            | Nic nie znika z grafiku bez wiedzy planisty.                                       |
| Zmiana decyzji            | Niemożliwa                                                             | Pracownik nie zobaczy odwróconego statusu.                                         |
| Usuwanie wniosku          | Żadnego: ani czekającego, ani rozstrzygniętego                         | Pełna historia wniosków po obu stronach.                                           |
| Edycja po decyzji         | Brak; wniosek tylko do odczytu                                         | Historia się nie zmienia, wystarczy jedna reguła w bazie.                          |
| Dni minione               | Decyzja działa, strona mówi, że dni minęły                             | Licznik da się wyczyścić ze śladem.                                                |
| Odrzucone wiersze         | Bez limitu                                                             | Każdy wymaga decyzji planisty, ryzyko jest teoretyczne.                            |
| Ślad decyzji              | Sam status                                                             | Tyle wymagają FR-007 i FR-014, bez nowych kolumn.                                  |
| „Mój grafik”              | Dopisek przy zmianie w czasie zatwierdzonej nieobecności               | Pracownik widzi sprzeczność, zanim powstanie nowa wersja.                          |
| Zatwierdzony grafik       | Osobna sekcja kolizji z nieobecnościami, zapis zatwierdzenia bez zmian | Planista nie przeoczy urlopu zaakceptowanego po zatwierdzeniu (dodane 2026-12-03). |
| Zapis statusu             | Funkcja SQL `decide_leave_request`, bez grantu na kolumnę              | Zna tylko dwa dozwolone przejścia.                                                 |
| Błąd sprawdzenia wpływu   | „Zaakceptuj” nieaktywne, „Odrzuć” działa                               | Nieodwracalnej akceptacji nie robi się na ślepo.                                   |

## Scope

**In scope:** migracja (funkcja decyzji, blokada zmiany i usuwania), trasa decyzji, strona wniosku z podglądem i przyciskami, teksty listy i panelu, dopisek na „Mój grafik”, sekcja kolizji na zatwierdzonym grafiku, testy, smoke, dokumentacja, wdrożenie.

**Out of scope:** cofanie decyzji, edycja i usuwanie wniosku, zdejmowanie przypisań, podgląd normy i godzin, powód i data decyzji, e-maile, limit odrzuconych, przyciski na liście, zmiany silnika reguł.

## Architecture / Approach

Baza trzyma granice: funkcja `security definer` robi jedyne przejście statusu, dwa wyzwalacze blokują planiście zmianę i usunięcie wniosku. Wpływ to czysta funkcja nad grafikami z okna wniosku, w których osoba ma zmiany (czytanie zaczyna się od jej przypisań), liczona tylko na stronie wniosku. Dopisek u pracownika liczy kolizję tak samo jak reguła `absence`.

## Phases at a Glance

| Phase                       | What it delivers                            | Key risk                                          |
| --------------------------- | ------------------------------------------- | ------------------------------------------------- |
| 1. Baza i trasa decyzji     | Funkcja, blokady, trasa, odmowy, smoke      | Przerobienie istniejących kroków smoke o usuwaniu |
| 2. Strona wniosku           | Podgląd wpływu, „Zaakceptuj” i „Odrzuć”     | Zagnieżdżony odczyt do potwierdzenia; limit CPU   |
| 3. „Mój grafik”             | Dopisek przy zmianie w czasie nieobecności  | Zmiany nocne na krawędziach                       |
| 4. Dokumentacja i wdrożenie | Dokumenty, `db push`, produkcja, pomiar CPU | Migracja przed kodem                              |

**Prerequisites:** S-14 (gotowe), Docker i lokalny Supabase, `npm ci` i lokalne `.dev.vars` w worktree, dostęp do hostowanego projektu.
**Estimated effort:** około 3–5 sesji; termin z PRD to 2026-12-06. Przy braku czasu odpada tylko faza 3.

## Open Risks & Assumptions

- Błędnie zaakceptowanego urlopu nie da się cofnąć w aplikacji; wymaga to edytora SQL.
- Zaakceptowany urlop zostaje krytyczną kolizją: gdy pracownik wróci wcześniej, grafiku z jego zmianą w te dni nie da się zatwierdzić.
- Odrzucone wpisy zostają na zawsze i mogą z czasem zapełnić listę nieobecności (limit 500).
- Po decyzji przy tym samym wpisie nie widać, kto i kiedy zdecydował.
- Podgląd to stan z chwili otwarcia strony i obejmuje najwyżej 30 grafików, w których osoba ma zmiany w oknie; po obcięciu akceptacja nadal działa, z jawną uwagą.
- Mediana CPU jest tuż pod limitem (9,66 z 10 ms); nowych stron nie zmierzymy przed wdrożeniem.
- Wniosek, który planista obszedł wcześniej własnym wpisem urlopu, po akceptacji da dwa nakładające się wpisy (reguły to znoszą).

## Success Criteria (Summary)

- Planista rozstrzyga wniosek, widząc kolidujące zmiany i braki obsady.
- Zaakceptowany urlop jest w grafiku krytyczną kolizją, odrzucony nie liczy się wcale, a pracownik widzi wynik.
- Wniosku nie zmieni ani nie usunie planista, także z pominięciem aplikacji, a pracownik nie przyzna sobie urlopu (dowód w smoke).
