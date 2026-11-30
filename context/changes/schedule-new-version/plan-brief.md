# Nowa wersja zatwierdzonego grafiku — Plan Brief

> Full plan: `context/changes/schedule-new-version/plan.md`

## What & Why

S-12 (FR-021): zatwierdzony grafik jest ostateczny, więc każda poprawka ma być nową wersją. Planista tworzy kopię, poprawia ją i zatwierdza, a pracownik widzi tylko najnowszą zatwierdzoną wersję.

## Starting Point

Grafik można zatwierdzić (S-08), a pracownik widzi swoje zatwierdzone grafiki (S-11). Baza nie zna wersji: poprawka to dziś osobny grafik, a pracownik widzi oba z uwagą, że nie wiadomo, który obowiązuje.

## Desired End State

Na stronie obowiązującego grafiku jest „Utwórz nową wersję”. Powstaje szkic z kopią, który można poprawić i zatwierdzić albo odrzucić. Pracownicy widzą tylko obowiązującą wersję i wiedzą, że się zmieniła; planista widzi całą historię.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Co zastępuje nowa wersja | tylko grafik, z którego powstała (linia wersji) | niezależne grafiki na te same dni nigdy się nie chowają |
| Data w wersji | stała | tydzień nie znika pracownikowi po przesunięciu |
| Szkice wersji | jeden na linię, z obowiązującej, można odrzucić | brak osieroconych kopii i wątpliwości, co jest najnowsze |
| Wpisy z generatora w kopii | zachowują oznaczenie | wierna kopia; koszt: „Usuń wygenerowane” zdejmie też raz zatwierdzone |
| Zmiany słownika od zatwierdzenia | szkic wersji je wymienia | pracownicy nie dostaną po cichu nowych godzin |
| Pracownik usunięty z wersji | karta z informacją, bez zmian | ciche zniknięcie tygodnia łatwo przeoczyć |
| Pracownik w nowej wersji | napis, że grafik zmieniono | wie, że ma sprawdzić ponownie |
| Lista planisty | wszystkie wersje, starsze „Zastąpiony” | historia bez nowej strony |
| Odpoczynek między tygodniami | poza zakresem | realne przed 06.12, bez zmian w regułach |
| Gdzie reguła widoczności | w SQL `my_schedule` | filtr w aplikacji nie ukryłby tygodnia osobie usuniętej |
| Kto zapisuje wersje | dwie funkcje `security definer` | sesja nie może zapisać kolumn ani usuwać grafików |

## Scope

**In scope:** `series_id` i `version`, tworzenie i odrzucanie wersji, stała data, widoczność dla pracownika, lista i strony planisty, lista zmian słownika w szkicu wersji, „Mój grafik”, smoke, dokumentacja.

**Out of scope:** reguły na styku tygodni, łączenie starych grafików w serie, porównywanie przypisań między wersjami, powiadomienia, usuwanie grafików poza szkicem wersji, zmiany w regułach i generatorze.

## Architecture / Approach

Baza trzyma niezmienniki (unikalny numer w serii, jeden szkic, stała data) i jest jedyną drogą do tworzenia wersji. `my_schedule` oddaje obowiązującą wersję każdej serii i dwie flagi: „zmieniony” i „w składzie”. Nad tym czysta usługa, dwie operacje API, mała wyspa z dwoma przyciskami i zmiany w istniejących stronach.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Baza: wersje i widoczność | migracja i dowód w smoke | stara wersja u pracownika; wyścig odrzucenia z zatwierdzeniem |
| 2. Logika i trasy planisty | reguły, `POST .../versions`, `DELETE` | idempotencja i nieaktualne strony |
| 3. Strony planisty | lista, panel wersji, stała data | dokładne asercje smoke listy i stron |
| 4. Widok pracownika, dokumentacja, wdrożenie | „Mój grafik” i wdrożenie | niedomknięte wdrożenie S-11 |

**Prerequisites:** lokalny Supabase (Docker) i `.dev.vars` wskazujący lokalny stack; kod S-08 i S-11 w `master`.
**Estimated effort:** ok. 3–4 sesje, 4 fazy; największa praca to smoke test.

## Open Risks & Assumptions

- Termin MVP 2026-12-06, a po S-12 zostają S-13 do S-15.
- Wynik wdrożenia S-11 na produkcji nie jest zapisany; `db push` zastosuje też jego migrację, jeśli jej brakuje.
- Szkic wersji liczy się na bieżących danych, więc może mieć naruszenia, których oryginał nie miał.
- Poprawki zrobione wcześniej jako osobne grafiki nie zostaną połączone w serie.
- Kto był tylko dopisany w wersji 2, też zobaczy napis „Grafik zmieniony”.

## Success Criteria (Summary)

- Planista poprawia zatwierdzony grafik przez nową wersję i ją zatwierdza, a stara zostaje w historii.
- Pracownik nigdy nie widzi zastąpionej wersji ani szkicu i wie o zmianie, także gdy go usunięto.
- Smoke i testy przechodzą, w tym izolacja danych pracownika.
