# Employee own schedule — Plan Brief

> Full plan: `context/changes/employee-own-schedule/plan.md`

## What & Why

Wycinek S-11: pracownik z kontem ma zobaczyć na telefonie własne zmiany z zatwierdzonych grafików (FR-014 w części o zmianach). To pierwsze dane grafiku udostępniane pracownikom, więc priorytetem jest to, żeby nie zobaczył niczego cudzego.

## Starting Point

Pracownik umie się zalogować (S-10), ale w bazie czyta tylko własny wiersz `employees`, a po zalogowaniu trafia na angielską stronę startową szablonu. Zatwierdzone grafiki (S-08) mają zamrożone nazwy i godziny zmian, wszystkie tylko dla planisty.

## Desired End State

Pracownik po zalogowaniu i przy powrocie na adres główny ląduje na „Mój grafik”: karty tygodni z siedmioma dniami, zmianami albo „brak zmiany”, godziną zatwierdzenia i sumą godzin. Domyślnie trwające i przyszłe, wcześniejsze z 12 miesięcy pod linkiem.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Dwa zatwierdzone grafiki na te same dni | Oba, z uwagą | Nic nie znika po cichu; ukrywanie wersji zrobi S-12 |
| Widoczne tygodnie | Trwające i przyszłe; wcześniejsze pod linkiem | Na telefonie od razu to, co ważne |
| Układ tygodnia | Wszystkie 7 dni, „brak zmiany” | Dzień bez zmiany nie wygląda na pominięty |
| Godziny | Suma tygodnia, bez normy | Bez dodatkowych danych o pracowniku |
| Nieobecności i wnioski | Nie w tym wycinku | Należą do S-13 i S-14, a to dane o zdrowiu |
| Strona po logowaniu | Pracownik prosto na grafik | Zero dodatkowych kliknięć na telefonie |
| Dostęp do danych | Funkcja SQL `security definer`, bez polityk na tabelach | Pracownik nie odczyta niczego więcej, także z pominięciem aplikacji |
| Etykieta grafiku | Ukryta | Wolny tekst planisty może ujawniać cudze sprawy |
| „Trwający” tydzień | Do ostatniego dnia, po nocnej zmianie dzień dłużej | Pracownik widzi tydzień, w którym jeszcze pracuje |
| Dodatki na stronie | Godzina zatwierdzenia i uwaga D6 | Rozróżnia dwa grafiki i zachowuje zastrzeżenie prawne |
| Powrót z aktywną sesją | `/` przekierowuje pracownika na grafik | Sesja trwa miesiącami, więc to zwykłe wejście (przegląd planu) |
| Grafiki zatwierdzone przed wdrożeniem | Przegląd na produkcji, testowe usuwa autor | Inaczej pracownik zobaczy dane testowe (przegląd planu) |
| Potwierdzenie zatwierdzenia | Dochodzi zdanie o widoczności dla pracowników | Zatwierdzenie staje się publikacją (przegląd planu) |

## Scope

**In scope:** funkcja `my_schedule`, strona `/my-schedule`, link na `/dashboard` i na „Brak dostępu”, przekierowanie pracownika po logowaniu, ustawieniu hasła i z `/`, zdanie w potwierdzeniu zatwierdzenia, testy, smoke, dokumentacja, przegląd grafików na produkcji, wdrożenie.

**Out of scope:** nieobecności i wnioski, wersje grafiku, współpracownicy, norma etatu, wskazania reguł, szkice, powiadomienia, kalendarz, offline, tłumaczenie ekranów szablonu.

## Architecture / Approach

`public.my_schedule(p_since)` oddaje płaskie wiersze tylko wywołującemu pracownikowi → `src/lib/my-schedule.ts` czyta je z kontrolą kompletności → czysta usługa `src/lib/services/my-schedule.ts` składa tygodnie → `src/pages/my-schedule.astro` renderuje je na serwerze, bez wyspy React.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Odczyt w bazie | Migracja z funkcją i dowód izolacji w smoke | Błąd w funkcji `definer` omija RLS |
| 2. Logika widoku | Czysta usługa, odczyt, testy | Granice dat i strefa czasowa |
| 3. Strona „Mój grafik” | Widok na telefon, dostęp, link, smoke | Czytelność przy 360 px |
| 4. Logowanie i wdrożenie | Przekierowania, dokumentacja, produkcja | Dane testowe na produkcji; `db push` przed `deploy` |

**Prerequisites:** S-10 i S-08 (gotowe), lokalny Supabase, `.dev.vars` ze stackiem lokalnym, własny SMTP w produkcji (potwierdzony 2026-11-27).
**Estimated effort:** około 2–3 sesje, 4 fazy; twardy termin projektu to 2026-12-06.

## Open Risks & Assumptions

- Do czasu S-12 usunięcie pracownika z nowego grafiku na ten sam tydzień nie ukrywa mu starych zmian.
- Funkcja `security definer` to trzecia w projekcie; jej treść jest jedyną ochroną danych, które oddaje.
- Klucz service-role omija blokadę zatwierdzonego grafiku; ręczne zmiany w bazie pracownik zobaczy.
- Grafiki testowe zatwierdzone na produkcji zobaczy każdy z ich składu, dopóki autor ich ręcznie nie usunie (nieodwracalnie).
- `?past=1` obejmuje 12 miesięcy; starszych tygodni pracownik nie zobaczy.

## Success Criteria (Summary)

- Pracownik na telefonie po zalogowaniu widzi swoje zmiany z zatwierdzonych grafików.
- Nie widzi cudzych danych, szkiców ani etykiet, także przy bezpośrednich wywołaniach bazy.
- Planista działa jak dotąd.
