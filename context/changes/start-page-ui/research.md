---
date: 2026-12-03T13:16:23+01:00
researcher: Claude Code
git_commit: bf1c131f494452978121423cdeb785e443ebd4de
branch: worktree-start-page-ui
repository: mactocz/astro
topic: "Audyt UI widoku / (strona startowa) w dwóch kierunkach"
tags: [research, codebase, ui, design-tokens, start-page, accessibility]
status: complete
last_updated: 2026-12-03
last_updated_by: Claude Code
last_updated_note: "Korekta rekomendacji o --ring (etap planu): przy 50% kryciu purple-400 pogarsza fokus"
---

# Research: Audyt UI widoku `/`

**Date**: 2026-12-03T13:16:23+01:00
**Researcher**: Claude Code
**Git Commit**: bf1c131f494452978121423cdeb785e443ebd4de (`src/` i `scripts/` bez różnic wobec `master`)
**Branch**: worktree-start-page-ui
**Repository**: mactocz/astro

## Research Question

Audyt UI widoku `/` w dwóch kierunkach (źródło → widoki, widok → źródło), z 3–5 zarzutami pod `## Charges`. Do tego:
wpływ zmiany wartości w `global.css` na `Button` w innych widokach, widoczność fokusu klawiatury na ciemnym tle oraz
założenia smoke testu i `access.test.ts` o `/` przy przekierowaniu planisty do `/planner`.

## Summary

- `/` to nietknięta strona startera. Anonim, planista i konto bez roli dostają tę samą treść, różni się tylko nagłówek
  (`src/components/Topbar.astro:6-29`); pracownik jest przekierowany przed renderem (`src/middleware.ts:29-31`).
- Pięć zarzutów (niżej): dwa architektoniczne, dwa o tokenach, jeden o współdzielonych komponentach.
- W sprawdzonym zbiorze 37 użyć `<Button>` zmiana `--primary`, `--accent`, `--secondary`, `--destructive` i
  `--background` nie zmienia tła ani tekstu przycisków, bo nadpisują je klasy dosłowne. Zmiana `--ring` zmienia fokus
  wszystkich 37.
- Fokus na `/` jest widoczny (domyślny pierścień Edge). Pierścień `Button` z `--ring` ma na karcie logowania kontrast
  2,43:1. Kandydat z audytu wstępnego o braku widocznego fokusu na `/` **nie potwierdził się**.
- Przekierowanie planisty zrobione tylko w middleware zmienia jeden z trzech kroków smoke, które robią `GET /`
  (`scripts/smoke.mjs:11284`).

## Charges

### C1. Planista i konto bez roli lądują po logowaniu na stronie, która nie zna ich stanu (przypadkowa architektura)

- Dowód: `src/pages/api/auth/signin.ts:22` kieruje każdą rolę poza pracownikiem na `/`
  (`src/lib/services/access.ts:59-61`). `src/components/Welcome.astro:28-35` pokazuje „Sign In” bez warunku na sesję,
  a `src/pages/auth/signin.astro:1-17` nie sprawdza, czy ktoś już jest zalogowany.
- Dla planisty droga do pracy to „Dashboard” (`src/components/Topbar.astro:10`) i „Panel planisty”
  (`src/pages/dashboard.astro:25-31`).
- Dla konta bez roli link „Dashboard” kończy się odmową: `/dashboard` to `any-role` (`access.ts:22`, `access.ts:72-75`),
  a smoke oczekuje 403 (`scripts/smoke.mjs:11145`).
- **Wpływ:** po zalogowaniu planista widzi przycisk „Sign In” i potrzebuje dwóch kliknięć, żeby dojść do panelu, od
  którego zaczyna się główny przepływ z PRD (`context/foundation/prd.md:34`).

### C2. Strona opisuje starter zamiast Shiftly, po angielsku (przypadkowa architektura, treść)

- Dowód: nagłówek i opis `Welcome.astro:23,26`; trzy karty o starterze `Welcome.astro:39-106`; domyślny tytuł karty
  przeglądarki `src/layouts/Layout.astro:10`, z którego spośród 21 stron korzysta tylko `src/pages/index.astro:6`.
- `Layout.astro:14` ustawia `lang="en"` na wszystkich 21 stronach (5 używa `Layout` wprost, 16 przez
  `PlannerLayout`). Trzy z nich są po angielsku (`/`, `/auth/signin`, `/dashboard`), 18 ma polski tytuł.
- Przy braku konfiguracji Supabase na angielskiej stronie pojawia się polski baner (`src/lib/config-status.ts:15`).
- **Wpływ:** osoba, która wchodzi na adres aplikacji, nie dowie się, że to Shiftly; deklarowany język nie zgadza się z
  treścią polskich widoków, więc czytnik ekranu może czytać je z angielską wymową.

### C3. Widok nie czyta tokenów (brakujące tokeny)

- Dowód: 25 linii z literałami (`Welcome.astro` 19, `Topbar.astro` 6), 0 klas tokenów. W 130 przeskanowanych plikach
  `.astro`/`.tsx`/`.ts` (bez testów) klasy tokenów występują w 7 liniach, wszystkich w
  `src/components/ui/button.tsx`.
- `src/styles/global.css:6-39` trzyma jasne, neutralne wartości, a tło aplikacji to literały hex poza tokenami
  (`global.css:113-115`).
- Rozjazd: nagłówek `/` ma gradient `from-blue-200 via-purple-200 to-pink-200` (`Welcome.astro:22`, 1 plik), a 20
  innych plików `from-blue-200 to-purple-200`. W `src/` jest 6 różnych przezroczystości `text-blue-100`
  (40, 50, 60, 70, 80, 90), a `bg-purple-600` występuje w 18 plikach.
- **Wpływ:** `/` wygląda inaczej niż reszta aplikacji, a zmiana koloru akcji wymaga edycji co najmniej 18 plików.

### C4. Ręczny przycisk i drugi nagłówek (brakujący współdzielony komponent)

- Dowód: `Welcome.astro:29-34` to link stylowany ręcznie zamiast `Button` / `buttonVariants`
  (`button.tsx:7-33`, `button.tsx:50`). `/` importuje z `components/ui` zero elementów (15 plików w `src/` to robi).
- `Topbar.astro:5-30` powiela nagłówek `src/layouts/PlannerLayout.astro:18-32`: inne etykiety, inny język
  („Sign out” / „Wyloguj się”). `Topbar` importuje tylko `Welcome.astro:2`.
- **Wpływ:** ta sama osoba widzi dwa różne nagłówki w dwóch językach, a poprawka w jednym nie trafia do drugiego.

### C5. Token fokusu ma za niski kontrast na ciemnym tle (brakujące tokeny, stan focus-visible)

- Dowód: `global.css:25` (`--ring: oklch(0.708 0 0)`) i `button.tsx:8` (`focus-visible:ring-ring/50`). Zmierzone na
  `/auth/signin`: pierścień `#63666e` na tle karty `#252b3b` to **2,43:1**, poniżej 3:1 wymaganych przez WCAG 1.4.11
  dla elementów nietekstowych; wobec wypełnienia przycisku 1,05:1.
- Pola formularzy mają już własny, czytelny kolor fokusu `purple-400` (`src/components/auth/FormField.tsx:81`):
  5,03:1 wobec tła i 3,64:1 wobec pola.
- **Wpływ:** osoba pracująca klawiaturą słabo widzi fokus na przyciskach `Button`; po zamianie przycisku na `/` na
  `Button` bez zmiany tokenu fokus byłby tam gorszy niż dziś.

## Detailed Findings

### Źródło → widoki

- **Wartości:** `global.css:6-39` (`:root`), `global.css:41-73` (`.dark`), publikacja przez `@theme inline`
  (`global.css:75-111`). Wyszukiwanie `class="dark"` i `className="dark` w `src/` nic nie zwróciło, więc blok `.dark`
  nie jest dziś włączany.
- **Reguły bazowe:** `global.css:117-124` nakłada `border-border outline-ring/50` na `*` i
  `bg-background text-foreground` na `body`.
- **Komponenty:** `src/components/ui/` (`button.tsx`, styl `new-york`; `LibBadge.astro`), `components.json` z
  `baseColor: neutral` i `cssVariables: true`.
- **Reguły dla agenta:** `CLAUDE.md` („Key conventions”) i `AGENTS.md` („Coding Style”) mówią o `components/ui` i
  `cn()`. W tych dwóch plikach nie znalazłem zachęty do wartości jednorazowych ani wymogu używania tokenów. Wzorce
  `.cursor/rules/*`, `.windsurfrules` i `.github/copilot-instructions.md` nie pasują do żadnego pliku.
- **Lint:** `eslint.config.js` (przeczytany w całości) nie ma reguły o klasach ani kolorach. Hooki pre-commit są
  nieaktywne (`AGENTS.md:51`), więc strażnik musiałby działać w lincie albo testach uruchamianych w CI.

### Widok → źródło

| Literał na `/`                                                  | Miejsce                                             | Rola                                      | Uwaga                                                          |
| --------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------- |
| gradient `bg-cosmic` `#0a0e1a` → `#0f1529` → `#0a0e1a`          | `global.css:114`, `Welcome.astro:5`                 | `--background` + utility czytające tokeny | `bg-cosmic` jest użyte w 6 miejscach                           |
| `text-white`                                                    | `Welcome.astro:31,56,79,101`                        | `--foreground` / `--primary-foreground`   |                                                                |
| `text-blue-100/60`, `/70`, `text-white/80`                      | `Welcome.astro:25,57,80,102`; `Topbar.astro:5,8,22` | `--muted-foreground`                      | trzeba wybrać jedną lub dwie wartości                          |
| `bg-purple-600 hover:bg-purple-500`                             | `Welcome.astro:31`                                  | `--primary`                               | `oklch(55.8% 0.288 302.321)`, hover `oklch(62.7% 0.265 303.9)` |
| `text-purple-300 hover:text-purple-100`                         | `Topbar.astro:10,14,24`; `Welcome.astro:51,73,96`   | kolor linku i ikony                       | shadcn nie ma tokenu „link”: wybór na etapie planu             |
| `border-white/10 bg-white/5`                                    | `Welcome.astro:40,62,85`; `Topbar.astro:5`          | `--border`, `--card`                      |                                                                |
| gradient nagłówka                                               | `Welcome.astro:22`                                  | brak tokenu shadcn                        | ujednolicić z 20 plikami albo dodać utility                    |
| trzy „orby” i pole gwiazd (`rgba`, `h-[350px]`, `blur-[120px]`) | `Welcome.astro:7-15`                                | dekoracja                                 | zostawić czy usunąć: wybór na etapie planu                     |
| brak                                                            |                                                     | `--ring`                                  | kandydat `purple-400`, `oklch(71.4% 0.203 305.504)`            |

Wartości palety pochodzą z `node_modules/tailwindcss/theme.css` (Tailwind 4.3.3).

### Przeciek zmian tokenów na inne widoki

Sposób: skrypt czyta `buttonVariants` z `button.tsx`, łączy je przez `tailwind-merge` z `className` każdego z 37 użyć
`<Button>` (w wyrażeniach warunkowych każdą gałąź osobno) i wypisuje klasy tokenów, które przetrwały.

- Tło i tekst: dwa trafienia (`LeaveDecision.tsx:110`, `InviteButton.tsx:38`) są fałszywe, bo po przeczytaniu kodu
  każda gałąź ma własne tło i `text-white` (`LeaveDecision.tsx:20-23,116`; `InviteButton.tsx:47-52`).
- 17 użyć `variant="outline"` ma własny kolor ramki i tło.
- Zostają `focus-visible:ring-ring/50` i `focus-visible:border-ring` (wszystkie 37) oraz klasy `aria-invalid:*`,
  których żadne z 37 użyć nie włącza.
- `--border`: skan znalazł 12 stringów klas z szerokością ramki bez koloru; wszystkie 12 dostaje kolor ze stałej lub
  warunku obok. W `src/` nie ma `<hr>`.
- `--ring` jest też kolorem `outline` na `*`: na `/` obliczony styl fokusu to `auto 1px oklab(0.708 0 0 / 0.5)`.
  Jak zmieni się domyślny pierścień po zmianie tokenu, nie sprawdziłem.
- `--foreground` / `--background`: działają na `body`. `PlannerLayout` i cztery strony z kartą (`access-denied`,
  `set-password`, `signin`, `dashboard`) ustawiają `text-white` na ramce lub karcie, a `Welcome.astro` na
  poszczególnych elementach. Nie sprawdziłem każdego elementu osobno: potrzebne zrzuty po zmianie.
- **Włączenie `.dark` przeciekłoby:** dla `variant="outline"` z typowymi klasami aplikacji zostają
  `dark:bg-input/30`, `dark:border-input` i `dark:hover:bg-input/50` (`button.tsx:16`), które przebiłyby
  `bg-white/10`. Rekomendacja: ciemne wartości wpisać do `:root` i nie dodawać klasy `dark`.

### Fokus klawiatury

Sposób: Edge headless przez DevTools protocol, klawisz Tab, 1280×900, dev server z worktree bez `.env` (widoczny
baner konfiguracji), wariant anonimowy.

- `/`: trzy elementy (link w banerze, „Sign in”, „Sign In”), każdy `:focus-visible` z domyślnym pierścieniem
  przeglądarki. Na zrzutach „Sign in” i „Sign In” jest dwukolorowy i widoczny (zrzutu linku w banerze nie oglądałem).
  Nie pochodzi on z klas widoku.
- `/auth/signin` (dla porównania): `Button` i pola jak w C5.
- Tylko Chromium (Edge). Firefox nie był sprawdzany, a PRD wymaga dwóch ostatnich wersji przeglądarek desktopowych
  (`prd.md:119`).

### Macierz stanów dla `/`

| Stan          | Dziś                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------- |
| default       | zbudowany z literałów (C3)                                                                         |
| hover         | jest na linkach i przycisku (`Welcome.astro:31`, `Topbar.astro:10,14,24`), literały                |
| focus-visible | domyślny przeglądarki, nie z tokenu                                                                |
| disabled      | N/A: żadna kontrolka na `/` nie bywa wyłączona                                                     |
| error         | tylko baner konfiguracji (`Layout.astro:22-35`); `Banner.astro` ma 9 linii hex poza plikami widoku |
| empty         | N/A: strona nie czyta danych (z sesji tylko `user`, `Topbar.astro:2`)                              |
| loading       | N/A: render po stronie serwera, w trzech plikach widoku nie ma wyspy (`client:`)                   |

Warianty sesji: anonim, planista, konto bez roli. Planisty i konta bez roli **nie renderowałem**; opis wynika z kodu.

### Co testy i dokumentacja zakładają o `/`

- `scripts/smoke.mjs` robi `GET /` w trzech krokach: anonim 200 (`:11087`), pracownik 302 na `/my-schedule`
  (`:11184-11185`), planista 200 (`:11284`). Kroki anonima i planisty sprawdzają tylko status, więc treść strony
  można zmienić bez poprawek w smoke.
- Logowanie planisty i konta bez roli oczekuje `Location: /` (`:403`), a wylogowanie też `/` (`:410`).
- Krok pracownika `GET //planner` wymaga, by w odpowiedzi nie było „Panel planisty” (`:11222-11228`); dziś to 302.
- `access.test.ts` sprawdza `decideAccess` i `homePath` (m.in. `:116`, `:241-256`). W plikach testów pod `src/` nie ma
  odwołania do middleware.
- **Przekierowanie w middleware** (obok pracownika, `middleware.ts:29-31`): zmienia się krok `:11284`; logowanie nadal
  odpowiada `Location: /`, więc `:403` zostaje. **Zmiana przez `homePath`** dotknęłaby też `signin.ts`,
  `set-password.ts:68`, `access.test.ts:241-256` i `smoke.mjs:403`.
- Do poprawienia w dokumentacji: akapit „Where an employee lands (S-11)” w `CLAUDE.md`.

### Język strony

Zmiana `lang` w `Layout.astro:14` na `pl` dla wszystkich stron źle oznaczyłaby `/auth/signin` i `/dashboard`, które są
po angielsku. Potrzebny jest parametr układu (domyślnie `pl`, `en` dla tych dwóch) albo ich tłumaczenie, które jest
poza zakresem tej zmiany.

## Korekta z etapu planu (2026-12-03)

**Zastępuje** wiersz `--ring` w tabeli „Widok → źródło” i rekomendację w punkcie 5 „Open Questions”: sama zmiana
`--ring` na `purple-400` **nie** poprawia fokusu przycisków `Button`.

`Button` rysuje pierścień jako `ring-ring/50` (`button.tsx:8`). Obliczenie (OKLCH → sRGB, krycie mieszane w sRGB;
dla dzisiejszego tokenu daje `#63666e`, czyli kolor zmierzony na zrzucie):

| Pierścień                     | Karta `#252b3b`, 50% | Karta, pełne | `bg-cosmic` `#0f1529`, 50% | `bg-cosmic`, pełne |
| ----------------------------- | -------------------- | ------------ | -------------------------- | ------------------ |
| dzisiejszy `oklch(0.708 0 0)` | 2,46:1               | 5,46:1       | 2,67:1                     | 7,01:1             |
| `purple-400`                  | 2,33:1               | 5,06:1       | 2,55:1                     | 6,49:1             |
| `purple-300`                  | 3,15:1               | 7,93:1       | 3,46:1                     | 10,17:1            |

Decyzja w planie: `purple-400` i pełne krycie w `button.tsx:8` oraz w `outline-ring/50` (`global.css:119`).

## Code References

- `src/pages/index.astro:1-8` - `/` składa `Layout` i `Welcome`
- `src/components/Welcome.astro:5-108` - cały widok
- `src/components/Topbar.astro:1-30` - nagłówek widoku
- `src/styles/global.css:6-124` - tokeny, `bg-cosmic`, reguły bazowe
- `src/components/ui/button.tsx:7-48` - warianty `Button`
- `src/middleware.ts:29-31` - przekierowanie pracownika z `/`
- `src/lib/services/access.ts:13-29,59-61` - ścieżki otwarte i `homePath`
- `src/layouts/Layout.astro:10,14,22-35` - tytuł, `lang`, baner

## Architecture Insights

- Aplikacja ma spójny ciemny wygląd, ale trzymany w klasach dosłownych w widokach. Plik tokenów został z konfiguracji
  shadcn: poza regułami bazowymi (`global.css:117-124`) czyta go tylko `Button`, którego klasy aplikacja w większości
  nadpisuje.
- Faktyczny kolor fokusu na polach i przyciskach zmian to `purple-400` (`focus:ring-purple-400` /
  `focus-visible:ring-purple-400` w 9 liniach w 7 plikach), a token `--ring` mówi co innego.
- Każda nowa strona pod `src/pages/` jest domyślnie tylko dla planisty (`access.ts:11-12`). Dotyczy to też strony
  „kitchen sink”, gdyby plan ją wybrał jako bramkę wizualną.
- W `package.json` nie znalazłem Playwright, Puppeteer ani Storybook.

## Historical Context (from prior changes)

- `context/archive/2026-10-20-role-based-access/plan.md:47` - istniejące strony zostawiono wtedy po angielsku
  (potwierdzone: trzy nadal są). Zapis powołuje się na PRD, ale w obecnym `prd.md` (przeczytanym w całości) nie
  znalazłem wymagania o języku interfejsu.
- `context/archive/2026-10-21-employee-roster/plan.md:47` - zmianę `lang="en"` odłożono do osobnej zmiany.
- `context/archive/2026-11-28-employee-own-schedule/plan.md:36` - tłumaczenie ekranów szablonu i `lang` były poza
  zakresem.
- `context/archive/2026-11-28-employee-own-schedule/plan-brief.md:31,69` - z `/` przekierowano tylko pracownika;
  „Planista działa jak dotąd”.
- `context/archive/2026-11-28-employee-own-schedule/reviews/plan-review.md:46-63` - ten sam problem co C1 opisano dla
  pracownika i rozwiązano przekierowaniem.

To odroczenia zakresu. W przejrzanych zapisach nie znalazłem decyzji, która zabrania zmiany `/`.

## Related Research

Brak: w `context/archive/` nie ma plików `research.md`.

## Open Questions

Decyzje produktowe do rozstrzygnięcia w planie (rekomendacje nie są zatwierdzone):

1. Przekierować zalogowanego planistę z `/` do `/planner`? Rekomendacja: tak, w middleware.
2. Co `/` pokazuje anonimowi i kontu bez roli? Rekomendacja: nazwę Shiftly, jedno zdanie i logowanie, a dla konta bez
   roli informację o braku roli i wylogowanie; karty o starterze usunąć.
3. Język: rekomendacja to `/` po polsku i parametr `lang` w układzie.
4. Token dla linków i los gradientu oraz dekoracji tła.
5. `--ring` = `purple-400` zmienia fokus 37 przycisków `Button` w innych widokach. Rekomendacja: tak, bo to poprawa
   (C5).
6. Bramka wizualna: zrzuty `/` w wariantach sesji albo strona „kitchen sink”. Wariant anonimowy nie wymaga kont,
   pozostałe wymagają lokalnego Supabase.

Braki w dowodach, które nie blokują planu: render `/` dla planisty i konta bez roli, Firefox, wygląd domyślnego
pierścienia po zmianie `--ring`.
