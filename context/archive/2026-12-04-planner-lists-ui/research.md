---
date: 2026-12-04T08:24:08+01:00
researcher: Claude Code
git_commit: be1fe56044bd891934d072d0ad846d0de8f295a7
branch: worktree-planner-lists-ui
repository: mactocz/astro
topic: "Audyt UI list planisty (/employees, /shifts, /schedules, /absences) w dwóch kierunkach"
tags: [research, codebase, ui, design-tokens, planner-lists, accessibility]
status: complete
last_updated: 2026-12-04
last_updated_by: Claude Code
---

# Research: Audyt UI list planisty

**Date**: 2026-12-04T08:24:08+01:00
**Researcher**: Claude Code
**Git Commit**: be1fe56044bd891934d072d0ad846d0de8f295a7 (`src/` i `scripts/` bez różnic wobec `master`)
**Branch**: worktree-planner-lists-ui
**Repository**: mactocz/astro

## Research Question

Audyt UI czterech list planisty w dwóch kierunkach (źródło → widoki, widok → źródło). Wynik: 3–5 zarzutów pod
`## Charges`, każdy z plik:linia i jednym zdaniem o wpływie na użytkownika.

## Summary

Pięć zarzutów. Dwa najważniejsze nie są kosmetyką: lista grafików z lokalnymi danymi ucina akcje przy oknie
768–1280 px, a wymuszony błąd odczytu każdej z czterech list kończył się pustą odpowiedzią 500. Trzy pozostałe to
kontrakt wyglądu: literały (dwa teksty poniżej 4,5:1), skopiowany markup, który już się rozjechał, i domyślny fokus
przeglądarki.

Badanie potwierdziło wszystkich pięciu kandydatów z `change.md`. Drugi (ucinane akcje) przy tekstach zwykłej
długości dotyczy jednej listy z czterech, a przy najdłuższych dozwolonych, bez spacji, trzech.

**Metoda** (2026-12-04): Edge bez okna przeciw `npm run preview` na lokalnym Supabase, jednorazowe konto planisty
(usunięte po przebiegach). W lokalnej bazie: 6 pracowników, 8 zmian, 16 grafików, 6 nieobecności. Pomiary „własne
dane” to same liczby; w pozostałych wariantach nazwiska, e-maile, nazwy zmian i etykiety podmieniono w DOM na
zmyślone. Zrzutów nie ma w repozytorium. Przeglądarka miała ukryte paski przewijania.

## Charges

### C1 — Lista grafików ucina akcje (przypadkowa architektura)

- **Gdzie:** `src/pages/schedules/index.astro:75-76,116-143` (osiem kolumn w ramce `overflow-x-auto`),
  `src/layouts/PlannerLayout.astro:17` (`max-w-4xl`, czyli 896 px).
- **Wpływ:** planista nie widzi „Obsadź” i „Podgląd” albo widzi ich fragment, więc musi odkryć przewijanie w bok,
  żeby otworzyć grafik.
- **Dowód** (21 linków akcji w 16 wierszach, własne dane):

  | Szerokość okna | Ramka / tabela | Linki przycięte | w tym całkiem poza ramką |
  | -------------- | -------------- | --------------- | ------------------------ |
  | 768            | 734 / 929      | 21              | 21                       |
  | 900            | 866 / 929      | 16              | 5                        |
  | 1024 i 1280    | 894 / 929      | 16              | 0                        |

  Przy etykiecie „Magazyn” od 1024 px nic nie jest przycięte (tabela 901 px mimo ramki 894: nadmiar to sam odstęp).
  Przy etykiecie z 55 znaków przy 900 px 16 linków jest całkiem poza ramką. Na zrzucie 768×900 pasek przewijania
  wypadałby pod dołem okna (dół ramki około 1020 px, odczytane ze zrzutu).

### C2 — Błąd odczytu nie ma widoku (przypadkowa architektura)

- **Gdzie:** `src/lib/employees.ts:79`, `shifts.ts:54`, `schedules.ts:143`, `absences.ts:147` (wyjątek); wywołania bez
  obsługi: `employees/index.astro:15`, `shifts/index.astro:12`, `schedules/index.astro:14`,
  `absences/index.astro:50-54`; w `src/pages` nie ma `500.astro`.
- **Wpływ:** gdy baza zawiedzie, planista dostaje białą stronę przeglądarki, bez nagłówka aplikacji, polskiego
  komunikatu i drogi powrotu.
- **Dowód:** przez lokalny pośrednik, który przepuszczał `/auth/v1/*` i odpowiadał 500 na `/rest/v1/*`, każda z
  czterech list odpowiedziała statusem 500, z ciałem długości 0 i bez `Content-Type`. Edge pokazał własne „Ta strona
  obecnie nie działa … HTTP ERROR 500”. Sprawdzone na `preview`, nie na produkcji.
- **Co już działa:** na liście nieobecności nieudane liczenie wniosków i sprawdzanie kolizji dają notę zamiast błędu
  (`absences/index.astro:43-49,67-94`).

### C3 — Literały zamiast tokenów, dwa teksty za słabe (brakujące tokeny)

- **Gdzie:** `employees/index.astro:29-129`, `shifts/index.astro:17-92`, `schedules/index.astro:56-190`,
  `absences/index.astro:147-290`, `components/employees/InviteButton.tsx:47-66`,
  `components/schedules/ScheduleNotice.astro:18`.
- **Wpływ:** przycisk „Dodaj…” traci czytelność po najechaniu, a podpowiedź, dlaczego nie da się zaprosić
  pracownika, jest blada.
- **Dowód:** biały tekst na `hover:bg-purple-500` ma **4,12:1** (w spoczynku 5,54, zmierzone); `Button` po najechaniu miałby 6,36 (wyliczone).
  „Dodaj e-mail pracownika” (`text-blue-100/50`, `InviteButton.tsx:57`) ma **4,03:1** w tabeli (wyliczone). Skan `/10x-ui`: 149
  trafień w 96 liniach tych sześciu plików, 0 klas tokenów.

### C4 — Skopiowany markup, który już się rozjechał (brakujący współdzielony komponent)

- **Gdzie:** tytuł (`employees:29`, `shifts:17`, `schedules:56`, `absences:147`), przycisk dodawania jako `<a>` z
  literałami (`:34`, `:22`, `:61`, `:152`), stan pusty (`:41`, `:29`, `:70`, `:189`), ramka tabeli (`:46`, `:34`,
  `:76`, `:194`), karty (`:101`, `:78`, `:150`, `:256`), link akcji (14 wystąpień).
- **Wpływ:** ta sama długa nazwa zachowuje się inaczej na każdej liście, aż do akcji, których nie da się otworzyć.
- **Dowód** (nazwisko i imię po 100 znaków bez spacji, dozwolone przez walidację):
  - `/employees` i `/absences` przy 768 i 1280: tabela 1154 / 1291 px w ramce `overflow-hidden` 894 px, wszystkie 6
    linków akcji poza ramką, **bez możliwości przewinięcia**;
  - karta pracownika przy 390: strona rozpycha się do 875 px, bo `employees/index.astro:107` nie ma `break-words`,
    które karta nieobecności ma (`absences/index.astro:259`);
  - w tabeli `break-words` nie pomaga: nieobecności je mają (`:218`), a i tak się nie mieszczą.

  Przy nazwisku i imieniu do 41 znaków ze spacją i łącznikiem te trzy tabele mieszczą się od 768 px.

### C5 — Linki i „Dodaj…” mają fokus przeglądarki zamiast pierścienia (dostępność, spójność)

- **Gdzie:** te same linki i przyciski co w C4; w czterech plikach list nie ma `focus-visible`. Wzorzec:
  `src/components/AppHeader.astro:13-14`.
- **Wpływ:** przy przechodzeniu Tabem fokus zmienia wygląd z fioletowego pierścienia na cienki obrys przeglądarki i z
  powrotem, więc łatwiej go zgubić w gęstej tabeli.
- **Dowód:** „Dodaj…”, „Edytuj”, „Obsadź”, „Podgląd”, „Pokaż starsze” i link kolizji: `outline: auto 1px`, bez
  pierścienia, także w `forced-colors`. Nagłówek i `InviteButton` (to `Button`): pierścień, a w `forced-colors` obrys
  2 px. Fokus **jest widoczny**; to niespójność, nie brak.

## Detailed Findings

### Źródło → widoki

- Wartości: `:root` w `src/styles/global.css`, w tym role `link`, `muted-foreground`, `secondary`, `border`,
  `success`, `warning`, `destructive`. Komponenty w `components/ui`: tylko `button.tsx` (z `buttonVariants`).
- Cztery strony list nie importują nic z `components/ui`; `InviteButton.tsx` importuje `Button` i nadpisuje jego
  kolory (`:47-52`).
- Żaden z sześciu plików nie jest na liście `src/lib/ui-guard.test.ts`.
- Reguły dla agenta: „Design tokens (UI)” w `CLAUDE.md` mówi, że pozostałe widoki mają literały, których nie należy
  kopiować; w tej regule i w `lessons.md` nie ma zachęty do wartości jednorazowych.

### Widok → źródło

| Literał dziś                                   | Gdzie                               | Czym pokryć                                   | Zmiana wyglądu                                                           |
| ---------------------------------------------- | ----------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------ |
| `from-blue-200 to-purple-200`                  | tytuły czterech list                | `from-title-from to-title-to`                 | nic                                                                      |
| `bg-purple-600 text-white hover:bg-purple-500` | „Dodaj…”, `InviteButton.tsx:51`     | `buttonVariants()`                            | po najechaniu ciemnieje                                                  |
| `border-white/10 bg-white/10`                  | ramki, karty, stan pusty            | `border-border bg-secondary` (jak `AuthCard`) | nic                                                                      |
| `divide-white/10`                              | `tbody`                             | `divide-border`                               | nic                                                                      |
| `text-white`                                   | nazwy                               | `text-foreground`                             | nic                                                                      |
| `text-blue-100/80`, `/60`, `/50`               | komórki, nagłówki, noty, podpowiedź | `text-muted-foreground`                       | komórki nieco ciemniejsze (7,76 → 6,3), nagłówki i podpowiedź jaśniejsze |
| `text-purple-300 hover:text-purple-100`        | linki akcji                         | `text-link hover:text-link-hover`             | nic                                                                      |
| `text-amber-200`, `border-amber-300/20` itd.   | noty nieobecności, `ScheduleNotice` | `warning`, `warning-foreground`               | drobna                                                                   |
| `border-white/20 bg-white/10`                  | `InviteButton.tsx:50`               | wariant `secondary` lub `outline` w `Button`  | drobna                                                                   |
| `text-green-300`, `text-red-300`               | `InviteButton.tsx:62,66`            | `text-success`, `text-destructive`            | czerwień mocniejsza                                                      |

### Stany (macierz 7 stanów, stan dzisiejszy)

| Stan          | Co jest                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------- |
| default       | tabela od 768 px, karty poniżej                                                                   |
| hover         | linki jaśnieją i dostają podkreślenie; „Dodaj…” jaśnieje (C3)                                     |
| focus-visible | niespójny (C5)                                                                                    |
| disabled      | tylko „Zaproś” bez e-maila, z podpowiedzią (C3)                                                   |
| error         | zaproszenie: komunikat pod przyciskiem (`InviteButton.tsx:65-70`); odczyt listy: brak widoku (C2) |
| empty         | zdanie w ramce, osobne dla trzech widoków nieobecności (`absences/index.astro:126-137`)           |
| loading       | strony renderowane na serwerze (N/A); „Wysyłanie...” w `InviteButton.tsx:54`                      |

### Telefon (390 px)

- Przy zwykłych i długich wartościach (do 55 znaków etykiety) żadna z czterech list nie przewija strony w bok.
- Lista 16 grafików ma 4200 px wysokości: każda karta to siedem linii (`schedules/index.astro:152-159`).
- „Pokaż starsze” (`absences/index.astro:179-185`) ma mniej niż 24 px wysokości.

### Pozostałe obserwacje (bez zarzutu)

- **Etykieta i przycisk konta potrafią sobie przeczyć:** pracownik z `userId`, ale bez `invitedAt` i `activatedAt`,
  ma „Bez konta” (`src/lib/services/invitation.ts:56-65`) i przycisk „Wyślij ponownie”, bo ten patrzy na samo
  `userId` (`employees/index.astro:80`, `InviteButton.tsx:21-26`). W lokalnych danych jest jeden taki wiersz.
- „następnego dnia” ma kolor linku, choć nie jest linkiem (`shifts/index.astro:58,84`).
- Między sekcjami nie ma nawigacji: nagłówek ma tylko „← Panel planisty” (`AppHeader.astro:18-21`).
- Karta pracownika pokazuje przycisk zaproszenia nad adresem e-mail (`employees/index.astro:107-121`).

### Zasięg poza listami

- `ScheduleNotice` importuje sześć stron: lista, `new`, `[id]`, `assign` grafików i `/my-schedule`.
- `InviteButton` importują dwie: lista pracowników i `employees/[id]`.
- `500.astro` dotyczyłby całej aplikacji. `/500` nie ma w tabeli ścieżek `src/lib/services/access.ts`, a ścieżka
  spoza niej jest tylko dla planisty: trzeba sprawdzić, czy strona błędu wyrenderuje się dla innych (nie badane).

## Ograniczenia dla planu

- **Smoke test przypina kolumny grafików:** wiersz ma mieć dokładnie 8 komórek w tej kolejności, status w siódmej,
  w ósmej „Edytuj Obsadź” albo „Podgląd” (`scripts/smoke.mjs:1859-1882,5947-5958`).
- Listy pracowników i nieobecności: dwa wpisy na osobę (`<tr>` i `<li>`) z `data-*` (`:2277-2289`, `:3674-3675`),
  komórki nieobecności po numerze (`:9519`, `:10248`), przycisk zaproszenia z samym tekstem (`:2250-2253`).
- `PlannerLayout` ma już wariant `wide` (`PlannerLayout.astro:8-9,17`, `max-w-7xl`). Z szerokości wynika (nie
  mierzone), że od 1024 px osiem kolumn by się zmieściło (poza etykietą bez spacji: tabela ma wtedy 1273 px), a przy 768–900 px nadal nie.
- **Zrzuty bez danych osobowych:** podmiana tekstów w DOM przed zrzutem zadziałała w tym badaniu; skrypt zrzutów
  dziś takich stron nie fotografuje (`scripts/start-page-shots.mjs:11-12`). Podmiana musi objąć każde pole z danymi, a
  kontrola przed zapisem powinna przerwać przebieg, gdy coś zostanie.

## Code References

- `src/pages/schedules/index.astro:75-148` — tabela grafików.
- `src/pages/employees/index.astro:40-133` — tabela i karty pracowników.
- `src/pages/absences/index.astro:158-295` — noty, tabela i karty nieobecności.
- `src/pages/shifts/index.astro:28-97` — tabela i karty zmian.
- `src/components/employees/InviteButton.tsx:33-72` — przycisk zaproszenia i jego stany.
- `src/layouts/PlannerLayout.astro:12-23` — kontener i nagłówek.

## Architecture Insights

- Cztery listy to jeden wzorzec (tytuł z licznikiem i akcją, noty, tabela lub karty, stan pusty) wpisany cztery
  razy. Różnice między kopiami są źródłem C4; C1 bierze się z ośmiu kolumn w wąskim kontenerze.
- Tylko lista grafików ma `overflow-x-auto`: komentarz w `schedules/index.astro:75` mówi, że przewija się „zamiast
  ucinać akcje”. Przewija się, ale akcje i tak są poza widokiem.

## Historical Context (from prior changes)

- `context/archive/2026-10-21-employee-roster/plan.md:263` i `2026-10-29-shift-dictionary/plan.md:241`: tabela na
  szerokim ekranie, karty na telefonie; nadal tak jest.
- `context/archive/2026-11-05-weekly-schedule-draft/plan.md:43`: NFR o telefonie dotyczy widoku pracownika; potwierdza
  to `context/foundation/prd.md:118`.
- Komentarz o przewijaniu listy grafików pochodzi z `137a99c` (schedule-new-version p3), który dodał kolumnę wersji:
  część o przewijaniu się zgadza, część o akcjach tylko częściowo (patrz C1).
- `context/archive/2026-11-26-schedule-approval/plan.md:72`: nowa kolumna na liście wymagała zmian w smoke teście;
  nadal obowiązuje.

## Related Research

- `context/archive/2026-12-03-start-page-ui/research.md` — tokeny i fokus.
- `context/archive/2026-12-03-signin-page-ui/research.md` — role błędu, powodzenia i ostrzeżenia, strażnik.

## Open Questions

1. Jak naprawić listę grafików: szerszy układ (`wide`), karty także na średnich szerokościach, mniej kolumn (wymaga
   zmiany smoke testu) czy przyklejona kolumna akcji?
2. Błąd odczytu: jedna strona `500.astro` dla aplikacji czy komunikat wewnątrz każdej listy z nagłówkiem?
3. Czy zrzuty z podmienionymi danymi mogą trafiać do repozytorium?
4. Czy rozbieżność „Bez konta” / „Wyślij ponownie” wchodzi do tej zmiany (to zachowanie, nie wygląd)?
5. Czy nawigacja między sekcjami i kolejność karty pracownika wchodzą w zakres?
