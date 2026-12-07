# Planner lists ui — Plan Brief

> Full plan: `context/changes/planner-lists-ui/plan.md`
> Research: `context/changes/planner-lists-ui/research.md`

## What & Why

Listy planisty mają dwa błędy, które przeszkadzają w pracy: lista grafików ucina „Obsadź” i „Podgląd”, a nieudany
odczyt kończy się stroną błędu przeglądarki. Przy okazji cztery kopie tego samego widoku przechodzą na tokeny i
wspólne elementy.

## Starting Point

Cztery strony z własnym, powtórzonym markupem i literałami; tokeny, strażnik literałów i skrypt zrzutów istnieją od
dwóch poprzednich zmian UI. Nie ma `500.astro` ani linków między sekcjami.

## Desired End State

Akcje na każdej liście są widoczne albo osiągalne przewinięciem, fokus to pierścień, błąd odczytu ma polską stronę z
drogą powrotu, a z każdej strony pod panelem da się przejść do innej sekcji jednym kliknięciem.

## Key Decisions Made

| Decision                        | Choice                                             | Why (1 sentence)                                            | Source   |
| ------------------------------- | -------------------------------------------------- | ----------------------------------------------------------- | -------- |
| Zakres                          | Jedna zmiana, cztery listy, widok na fazę          | Listy mają tę samą budowę i te same problemy.               | Research |
| Lista grafików                  | Szeroki układ, karty poniżej 1024 px               | Akcje widoczne bez usuwania kolumn i bez zmian smoke testu. | Plan     |
| Błąd odczytu                    | Jedna `500.astro` dla aplikacji                    | Obejmuje też pozostałe strony, które dziś dają pustą 500.   | Plan     |
| Zrzuty                          | Podmienione dane, w repozytorium                   | Bramka jak dotąd, bez danych osobowych.                     | Plan     |
| „Bez konta” / „Wyślij ponownie” | Poza zakresem                                      | To logika zaproszeń, nie wygląd.                            | Plan     |
| Dodatki                         | Nowa kolejność karty pracownika i nawigacja sekcji | Adres nad przyciskiem; przejście bez wracania na panel.     | Plan     |
| Gdzie nawigacja                 | Tylko strony z „← Panel planisty”                  | Panel ma kafelki, a smoke test liczy linki innych stron.    | Plan     |
| Strona błędu                    | `AuthCard`, bez nagłówka z sesją                   | Przy awarii logowania nagłówek mówiłby nieprawdę.           | Plan     |

## Scope

**In scope:** C1–C5 na czterech listach; `InviteButton` i `ScheduleNotice` (widoczne też gdzie indziej);
`500.astro`; linki sekcji w nagłówku; karta pracownika; bramka zrzutów, strażnik, smoke test, `CLAUDE.md`.

**Out of scope:** rozbieżność „Bez konta”; panel, podstrony i siatki; usuwanie kolumn, filtrowanie, stronicowanie;
komunikat błędu osobny dla każdej listy; Firefox.

## Architecture / Approach

`components/lists/` (nagłówek, stan pusty, ramka tabeli, klasy) przyjmują cztery strony; wiersze z atrybutami
potrzebnymi smoke testowi zostają w stronach. Lista sekcji to czysty moduł z testami, używany przez `AppHeader`.
Błąd odczytu przejmuje mechanizm `500.astro` z Astro.

## Phases at a Glance

| Phase                             | What it delivers                    | Key risk                                      |
| --------------------------------- | ----------------------------------- | --------------------------------------------- |
| 1. Bramka i zrzuty „przed”        | Zestaw `lists` z podmianą danych    | Prawdziwe dane na zrzucie                     |
| 2. Wspólne elementy i grafiki     | `components/lists/`, naprawione C1  | Łamanie zwykłych wyrazów w wąskich kolumnach  |
| 3. Zmiany                         | `/shifts` na wspólnych elementach   | Małe                                          |
| 4. Pracownicy                     | Lista, przycisk zaproszenia, karta  | Smoke test czyta przycisk i wiersze           |
| 5. Nieobecności                   | Lista i noty                        | Smoke test czyta noty po atrybutach           |
| 6. Błąd odczytu i nawigacja       | `500.astro`, linki sekcji           | Strona błędu sprawdzana tylko przez pośrednik |
| 7. Stany, bramka i zabezpieczenie | Zrzuty „po”, macierz stanów, reguła | Stan pusty trzech list nieosiągalny lokalnie  |

**Prerequisites:** działający lokalny Supabase i `.dev.vars` z jego wartościami.
**Estimated effort:** 3–4 sesje na 7 faz, z ręcznym potwierdzeniem po każdej.

## Open Risks & Assumptions

- Podmiana danych na zrzutach obejmuje znane pola; nowe pole z danymi trzeba do niej dopisać.
- Działanie `500.astro` wynika ze źródła Astro i zostanie sprawdzone w fazie 6 na `preview`, nie na produkcji.
- Błąd rzucony w trakcie renderowania komponentu, po wysłaniu początku strony, może nie dostać strony błędu; odczyty
  list dzieją się przed renderem.
- Strona grafików będzie szersza niż pozostałe listy.

## Success Criteria (Summary)

- Planista otwiera „Obsadź” i „Podgląd” bez szukania ich poza ekranem.
- Po awarii odczytu widzi polski komunikat i może wrócić.
- Listy nie mają literałów i pilnuje tego test w CI.
