# Start page ui — Plan Brief

> Full plan: `context/changes/start-page-ui/plan.md`
> Research: `context/changes/start-page-ui/research.md`

## What & Why

Strona `/` to nadal angielska strona startera: nic nie mówi o Shiftly, zalogowanym proponuje logowanie i nie czyta
tokenów z repozytorium. Zmieniamy ten jeden widok tak, żeby opisywał aplikację, korzystał ze wspólnych wartości i
komponentów oraz miał zabezpieczenie przed powrotem do kolorów wpisanych na sztywno.

## Starting Point

`/` składa się z `Welcome.astro` i `Topbar.astro` (25 linii z literałami, 0 klas tokenów). Tokeny w `global.css` są
jasne i prawie nieużywane. Z `/` przekierowany jest tylko pracownik.

## Desired End State

Anonim widzi po polsku nazwę Shiftly, hasło, logowanie i trzy karty o funkcjach. Konto bez roli dostaje informację i
wylogowanie. Planista trafia od razu na `/planner`. `/` i strony planisty mają jeden nagłówek, a fokus klawiatury
jest czytelny w całej aplikacji.

## Key Decisions Made

| Decision        | Choice                                        | Why (1 sentence)                                          | Source   |
| --------------- | --------------------------------------------- | --------------------------------------------------------- | -------- |
| Planista na `/` | Przekierowanie na `/planner` w middleware     | Jedno miejsce działa po logowaniu i przy powrocie z sesją | Plan     |
| Układ strony    | Nagłówek, hasło i trzy karty                  | Nowej osobie tłumaczy, do czego służy aplikacja           | Plan     |
| Dekoracje tła   | Usunięte                                      | Inne strony ich nie mają, a były kolorami na sztywno      | Plan     |
| Nagłówek        | Wspólny `AppHeader` dla `/` i `PlannerLayout` | Zamyka duplikat zamiast go odkładać                       | Plan     |
| Język           | `/` po polsku, `lang` jako parametr układu    | Poprawny język na 21 stronach małą zmianą                 | Plan     |
| Fokus           | `purple-400` w pełnym kryciu                  | Przy 50% kryciu byłby gorszy niż dziś (2,33:1)            | Plan     |
| Ciemne wartości | W `:root`, bez klasy `.dark`                  | Włączenie `.dark` zmieniłoby przyciski `outline`          | Research |
| Wygląd          | Tokeny odwzorowują obecne kolory              | Najpierw widok ma czytać tokeny, nie nowy motyw           | Research |
| Bramka wizualna | Zrzuty prawdziwej strony skryptem             | Bez nowych zależności i tras, z prawdziwym middleware     | Plan     |

## Scope

**In scope:**

- tokeny w `global.css`, pełny fokus w `Button` i w domyślnym obrysie;
- `AppHeader`, nowy `Welcome`, usunięcie `Topbar`;
- przekierowanie planisty, `lang` i tytuł, kroki smoke testu;
- skrypt zrzutów, macierz stanów, test-strażnik, reguła w `CLAUDE.md` i `AGENTS.md`.

**Out of scope:**

- tłumaczenie logowania i `dashboard`;
- `Banner.astro` i literały w pozostałych widokach;
- nowe zależności, zmiany celu logowania, testy w Firefoksie.

## Architecture / Approach

Wartości w `:root` → `@theme inline` → klasy tokenów w `AppHeader` i `Welcome`. `AppHeader` czyta sesję z
`Astro.locals` i służy obu układom. `startPageRedirect(role)` w `access.ts` decyduje, dokąd middleware wysyła
zalogowanego z `/`.

## Phases at a Glance

| Phase                     | What it delivers                       | Key risk                                          |
| ------------------------- | -------------------------------------- | ------------------------------------------------- |
| 1. Baza, tokeny i fokus   | Zrzuty „przed”, tokeny, czytelny fokus | Nieoczekiwana zmiana wyglądu innych stron         |
| 2. Nagłówek i widok       | Wspólny nagłówek, nowa treść `/`       | Różnica w nagłówku 16 stron planisty i pracownika |
| 3. Wejście na `/`         | Przekierowanie planisty, `lang`, smoke | Smoke wymaga aktualnej lokalnej bazy              |
| 4. Stany i zabezpieczenie | Zrzuty „po”, test-strażnik, reguła     | Strażnik obejmuje tylko trzy pliki                |

**Prerequisites:** działający lokalny Supabase i Edge; `.dev.vars` w worktree z wartościami lokalnego stacku.
**Estimated effort:** około 2 sesji, 4 fazy.

## Open Risks & Assumptions

- Treść kart i zdań jest propozycją; można ją zmienić przed fazą 2 bez wpływu na resztę planu.
- Zmiana fokusu jest widoczna we wszystkich widokach z `Button` i na linkach.
- Najechanie na przycisk logowania przyciemni go (zachowanie `Button`), zamiast rozjaśniać jak dziś.
- Zrzuty (kilkanaście PNG) trafiają do repozytorium; nie obejmują stron z danymi pracowników.
- Skrypt zrzutów leży w `scripts/`, nie w folderze zmiany, bo lint objąłby go regułami z typami.
- Fokus sprawdzamy tylko w Chromium.

## Success Criteria (Summary)

- Każdy, kto wejdzie na `/`, widzi treść pasującą do swojego stanu albo trafia od razu do swojej części aplikacji.
- Fokus klawiatury ma co najmniej 3:1 wobec tła.
- Dopisanie koloru na sztywno do widoku `/` oblewa test w CI.
