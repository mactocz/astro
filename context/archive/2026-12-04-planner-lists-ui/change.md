---
change_id: planner-lists-ui
title: Planner lists ui
status: archived
created: 2026-12-04
updated: 2026-12-07
archived_at: 2026-12-07T07:36:53Z
---

## Notes

Zmiana wizualna prowadzona przez `/10x-ui`: audyt i poprawa list planisty.

- **Widoki:** `/employees`, `/shifts`, `/schedules`, `/absences` (cztery pliki `src/pages/<sekcja>/index.astro`) z
  `InviteButton.tsx` i `ScheduleNotice.astro`.
- **Wyjątek od „jednego widoku na zmianę”** (decyzja autora, 2026-12-04): listy mają tę samą budowę i te same
  problemy, więc wspólne elementy powstają od razu pod wszystkie cztery. W planie: jeden widok na fazę.
- **Źródło tokenów:** `src/styles/global.css` (`:root`, `@theme inline`). **Komponenty:** `src/components/ui` (tylko
  `button.tsx`); poza nim `AppHeader.astro` i `components/auth/`.
- **Wariant kontraktu:** istniejący system projektowy (zmiany `start-page-ui` i `signin-page-ui` w
  `context/archive/`): rozszerzamy go. Reguła „Design tokens (UI)” w `CLAUDE.md`, strażnik
  `src/lib/ui-guard.test.ts`, bramka `scripts/start-page-shots.mjs`. W `context/foundation/lessons.md` jest reguła o
  fokusie w `forced-colors`.

### Decyzje w trakcie wdrażania

- **Szerokość list** (autor, 2026-12-04, przy fazie 3): wszystkie cztery listy są tak szerokie jak lista grafików
  (`PlannerLayout wide`). Plan przewidywał szeroką stronę tylko dla grafików. Zrobione razem z fazą 3, także dla
  pracowników i nieobecności; fazy 4 i 5 zachowują `wide`. Podstrony i formularze zostają wąskie.
- **Otwarta obserwacja** (po fazie 4, bez decyzji autora): komunikat błędu pod przyciskiem zaproszenia poszerza kolumnę
  „Konto” i przesuwa pozostałe kolumny, tak jak przed zmianą. Możliwa poprawka: ograniczyć szerokość komunikatu. Do
  rozważenia przy stanach w fazie 7. Po fazie 7 nadal otwarta (opisana w `visual-gate.md`, „Czego bramka nie obejmuje”).
- **Dodatki poza planem** (przegląd `reviews/impl-review.md`, F10, zaakceptowane): pomocnik `textOf` smoke testu tnie
  całe znaczniki (`ANY_TAG`), bo klasy `buttonVariants` zawierają `>` (faza 5); zdanie o `500.astro` i linkach sekcji w
  „Rendering mode” w `CLAUDE.md`; zrzuty `list-nav-subpage-390`, `list-nav-forced-390`,
  `list-employees-invite-disabled-1280`, `list-absences-requests-empty-1280`; zestaw `error` skryptu zrzutów odmawia
  pracy bez zmiennych Supabase. Poprawki z przeglądu (F1–F9) opisane w raporcie przeglądu.

### Pytanie badawcze

Audyt UI czterech list planisty w dwóch kierunkach (źródło → widoki, widok → źródło). Wynik: 3–5 zarzutów pod
`## Charges` w `research.md`, każdy z plik:linia i jednym zdaniem o wpływie na użytkownika.

### Kandydaci z audytu wstępnego (2026-12-04, z odczytu kodu, do weryfikacji)

Uporządkowane od największego spodziewanego wpływu. Żadnego nie sprawdzono jeszcze w przeglądarce.

1. **Błąd odczytu nie ma widoku:** odczyty list rzucają wyjątek (`src/lib/employees.ts:79`, `shifts.ts:54`,
   `schedules.ts:143`, `absences.ts:147`; wywołania: `employees/index.astro:15`, `shifts/index.astro:12`,
   `schedules/index.astro:14`, `absences/index.astro:50`), a `src/pages` nie ma `500.astro`. Do sprawdzenia, co wtedy
   widzi planista.
2. **Tabele mogą ucinać akcje:** ramki tabel mają `overflow-hidden` (`employees/index.astro:46`,
   `shifts/index.astro:34`, `absences/index.astro:194`), a lista grafików z ośmioma kolumnami przewija się w bok
   (`schedules/index.astro:75-76`). Kontener `PlannerLayout.astro:17` to `max-w-4xl`. Do sprawdzenia przy 768 i 1280.
3. **Fokus domyślny przeglądarki:** w czterech listach nie ma `focus-visible`; linki akcji i przyciski „Dodaj…” nie
   mają pierścienia, który ma nagłówek (`AppHeader.astro:13-14`).
4. **Skopiowane elementy zamiast komponentów:** tytuł (4×: linie 29, 17, 56, 147), przycisk dodawania jako `<a>` z
   literałami mimo `buttonVariants` (4×: 34, 22, 61, 152), stan pusty (4×: 41, 29, 70, 189), link akcji (14×) i para
   „tabela + karty”.
5. **Literały zamiast tokenów:** 149 trafień w 96 liniach sześciu plików, 0 klas tokenów w tych plikach. Przycisk
   „Dodaj…” jaśnieje po najechaniu (`hover:bg-purple-500`), a `Button` ciemnieje.

Skan przed zmianą (trafienia / linie): `employees/index.astro` 27/17, `shifts/index.astro` 27/17,
`schedules/index.astro` 42/28, `absences/index.astro` 41/27, `InviteButton.tsx` 9/6, `ScheduleNotice.astro` 3/1.

### Ograniczenia

- **Smoke test czyta HTML tych stron** (`scripts/smoke.mjs`): pracownik i nieobecność występują dwa razy, jako `<tr>`
  i `<li>` z `data-employee-id` / `data-absence-id` (`:2277-2289`, `:3674-3675`); przycisk zaproszenia ma mieć w
  środku sam tekst (`:2250-2253`); linki porównuje po `href` i tekście (`:2336-2343`); noty listy nieobecności szuka
  po atrybutach `data-absence-*` na `<p>`, `<a>` i `<span>` (`:3778-3785`, `:9665`).
- **Zrzuty a dane osobowe:** listy pokazują nazwiska, e-maile i nieobecności (L4 to dane o zdrowiu). Lokalna baza
  może mieć dane autora, a skrypt zrzutów celowo omija strony z danymi pracowników
  (`scripts/start-page-shots.mjs:11-12`). Nie wolno ich commitować; `supabase db reset` nie wchodzi w grę.
- `Cache-Control: no-store` na listach z danymi osobowymi zostaje.
- `ScheduleNotice` jest też na `/my-schedule` i trzech stronach grafiku, a `InviteButton` na `/employees/[id]`.

### Do rozstrzygnięcia na etapie planu

- Jak zrobić bramkę wizualną list bez danych osobowych w repozytorium.
- Czy brak nawigacji między sekcjami (nagłówek ma tylko „← Panel planisty”, `AppHeader.astro:18-21`) wchodzi w zakres.
- Czy zmienić kolejność karty pracownika na telefonie (przycisk zaproszenia stoi nad adresem e-mail,
  `employees/index.astro:107-121`).

### Poza zakresem

Podstrony i formularze tych sekcji (`new`, `[id]`, `assign`), siatki grafiku, `/planner`, `/my-schedule`,
`/my-absences`, `/dashboard`, `/access-denied`.
