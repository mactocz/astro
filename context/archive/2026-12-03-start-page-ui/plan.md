# Start page ui Implementation Plan

## Overview

Strona startowa `/` przestaje być stroną startera. Po zmianie pokazuje Shiftly po polsku, czyta tokeny z
`global.css`, ma wspólny nagłówek ze stronami planisty i używa `Button` zamiast ręcznego przycisku. Zalogowany
planista trafia z `/` na `/planner`. Fokus klawiatury dostaje czytelny kolor w całej aplikacji, a test i reguła dla
agenta pilnują, żeby widok nie wrócił do kolorów wpisanych na sztywno.

Zarzuty C1–C5 pochodzą z `research.md`. Każdy ma fazę: C1 → faza 2 i 3, C2 → faza 2 i 3, C3 → faza 1 i 2,
C4 → faza 2, C5 → faza 1.

## Current State Analysis

- `src/pages/index.astro` składa `Layout` i `Welcome.astro`; `Welcome` importuje `Topbar.astro`. Oba pliki widoku
  mają razem 25 linii z literałami i żadnej klasy tokenu.
- Tokeny w `src/styles/global.css:6-39` mają jasne, neutralne wartości. Czytają je tylko reguły bazowe
  (`global.css:117-124`) i `Button`.
- `Button` rysuje fokus jako `ring-ring/50` (`src/components/ui/button.tsx:8`).
- `src/middleware.ts:29-31` przekierowuje z `/` tylko pracownika. Planista i konto bez roli widzą stronę startera z
  przyciskiem „Sign In”.
- `src/layouts/Layout.astro:10,14` ma tytuł „10x Astro Starter” i `lang="en"` dla wszystkich 21 stron.
- `src/layouts/PlannerLayout.astro:18-32` ma własny nagłówek, którego `Topbar` jest angielskim duplikatem.
- Lokalny Supabase tego projektu działa (kontenery `*_10x-astro-starter`); worktree nie ma `.env` ani `.dev.vars`.

## Desired End State

- Anonim na `/` widzi po polsku: nagłówek „Nie jesteś zalogowany / Zaloguj się”, nazwę Shiftly, hasło, przycisk
  logowania i trzy karty o funkcjach.
- Konto bez roli widzi ten sam układ z e-mailem i „Wyloguj się” w nagłówku, a zamiast przycisku informację o braku
  roli.
- Planista jest przekierowany na `/planner`, pracownik na `/my-schedule`.
- `/` i strony w `PlannerLayout` używają jednego komponentu nagłówka; strony planisty wyglądają jak dziś.
- Pierścień fokusu to `purple-400` w pełnym kryciu: co najmniej 3:1 wobec tła.
- Skan literałów na plikach widoku zwraca 0 linii i pilnuje tego test w CI.

Weryfikacja: komendy z kryteriów sukcesu, `npm run smoke` na lokalnym stacku i zrzuty „przed” oraz „po”.

### Key Discoveries:

- Sama zmiana `--ring` na `purple-400` pogorszyłaby fokus: przy 50% kryciu wychodzi 2,33:1 wobec karty `#252b3b`
  (dziś 2,46:1), w pełnym kryciu 5,06:1. Trzeba zmienić też `button.tsx:8` i `global.css:119`.
- W 37 sprawdzonych użyciach `<Button>` tło i tekst są nadpisane klasami literalnymi, więc nowe wartości
  `--primary`, `--accent`, `--secondary` i `--background` nie zmienią ich wyglądu. `--ring` zmieni fokus wszystkich.
- Włączenie klasy `.dark` zmieniłoby przyciski `outline` (`button.tsx:16`), więc ciemne wartości idą do `:root`.
- `scripts/smoke.mjs:9774` odfiltrowuje przycisk o tekście dokładnie „Wyloguj się”: wspólny nagłówek musi go
  zachować jako `<button>`.
- `scripts/smoke.mjs` robi `GET /` w trzech krokach (`:11087` anonim, `:11184` pracownik, `:11284` planista); konta
  bez roli na `/` nie sprawdza.
- CI przed smoke testem czeka na anonimowe `GET /` ze statusem 2xx (`.github/workflows/ci.yml:61`).
- Import `?raw` plików `.astro` działa w testach Vitest w workerd (sprawdzone próbnym testem, usuniętym).
- `eslint .` obejmuje `context/`; skrypty `.mjs` mają osobną konfigurację tylko pod `scripts/**`
  (`eslint.config.js:145-150`).

## What We're NOT Doing

- Tłumaczenia `/auth/signin` i `/dashboard` (zostają po angielsku, z `lang="en"`).
- Przerabiania kolorów w `Banner.astro` (stan błędu konfiguracji, wspólny dla wszystkich stron).
- Przenoszenia literałów w pozostałych widokach na tokeny, w tym `focus:ring-purple-400` na polach.
- Usuwania ani włączania bloku `.dark`; dodawania `color-scheme: dark`.
- Zmiany `homePath`, celu logowania i celu po ustawieniu hasła.
- Przekierowania zalogowanych z `/auth/signin`.
- Nowych zależności: bez shadcn `Card`, Playwright i wtyczek lint.
- Automatycznych testów w Firefoksie.

## Implementation Approach

Kolejność z `/10x-ui`: najpierw punkt odniesienia i wartości tokenów, potem widok, potem wejście na stronę, na końcu
stany i zabezpieczenie. Wartości tokenów odwzorowują obecny ciemny wygląd, nie wybierają nowego motywu. Nagłówek
staje się komponentem Astro z tymi samymi klasami, które ma dziś `PlannerLayout`, tylko wyrażonymi tokenami.
Decyzja o przekierowaniu jest czystą funkcją w `access.ts`, żeby dało się ją testować bez middleware.

## Critical Implementation Details

- **Kolejność:** zrzuty „przed” muszą powstać, zanim zmieni się `global.css`, `button.tsx` lub którykolwiek widok.
- **Środowisko:** `.dev.vars` w worktree dostaje wyłącznie wartości z `npx supabase status -o env`. Nie kopiuj
  `.env` ani `.dev.vars` z głównego checkoutu: wskazują na hostowany Supabase. Nie uruchamiaj `supabase db reset`
  ani `supabase stop`: lokalny stack ma dane autora i wystartował z głównego checkoutu.
- **Dev server:** uruchomiony przez agenta odłącza się w tło. Zatrzymaj go po właścicielu portu 4321, po
  sprawdzeniu, że to własny proces.
- **Zrzuty w repozytorium:** nie mogą obejmować stron z danymi pracowników (lokalna baza może mieć dane autora).
  Do porównań w fazach 1–3 podaj w `--out` katalog tymczasowy; commitowane są tylko `screenshots/before/` i
  `screenshots/after/`.

## Phase 1: Baza, tokeny i fokus

### Overview

Zrzuty stanu wyjściowego, potem wartości tokenów i czytelny fokus. Poza fokusem wygląd żadnej strony nie powinien się
zmienić.

### Changes Required:

#### 1. Skrypt zrzutów

**File**: `scripts/start-page-shots.mjs`

**Intent**: Bramka wizualna bez nowych zależności: headless Edge przez DevTools Protocol, używany przed zmianą, po
niej i przy kolejnych pracach nad `/`.

**Contract**: Argument `--out <katalog>`; zmienne `BASE_URL` (domyślnie `http://localhost:4321`), `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `BROWSER_PATH` (domyślnie Edge). Przed pierwszym żądaniem kończy się błędem, gdy host
`BASE_URL` lub `SUPABASE_URL` nie jest `127.0.0.1` ani `localhost`. Tworzy przez admin API konto planisty i konto bez
roli (`shots-<runId>-…@example.com`), loguje je przez `/api/auth/signin` w czystych ciasteczkach i usuwa w `finally`.
Bez zmiennych Supabase robi tylko warianty anonimowe. Zapisuje PNG i wypisuje dla każdego zrzutu końcowy URL, a dla
każdego zrzutu fokusu obliczone `outline` i `box-shadow`. Elementy wybiera kolejnością Tab i `querySelectorAll`, nie
tekstem. Lista:

| Nazwa               | Konto    | Strona                                       | Szerokość  |
| ------------------- | -------- | -------------------------------------------- | ---------- |
| `anon-home`         | brak     | `/`                                          | 1280 i 390 |
| `norole-home`       | bez roli | `/`                                          | 1280 i 390 |
| `planner-home`      | planista | `/` (po zmianie kończy na `/planner`)        | 1280       |
| `planner-panel`     | planista | `/planner`                                   | 1280 i 390 |
| `anon-home-focus-N` | brak     | `/`, każdy przystanek Tab                    | 1280       |
| `anon-home-hover-N` | brak     | `/`, każdy link i przycisk                   | 1280       |
| `anon-signin-focus` | brak     | `/auth/signin`, fokus na przycisku wysyłania | 1280       |

#### 2. Globalne identyfikatory dla skryptów

**File**: `eslint.config.js`

**Intent**: Skrypt używa globali Node, których konfiguracja `scripts/**` nie wymienia.

**Contract**: W `scriptsConfig` dochodzą tylko globale, których skrypt naprawdę używa (np. `setTimeout`, `WebSocket`,
`Buffer`).

#### 3. Zrzuty „przed”

**File**: `context/changes/start-page-ui/screenshots/before/`

**Intent**: Punkt odniesienia do porównań, zrobiony na niezmienionym kodzie.

**Contract**: Wszystkie pozycje z listy skryptu.

#### 4. Wartości tokenów i ich źródło

**File**: `src/styles/global.css`, `context/changes/start-page-ui/tokens.md`

**Intent**: Tokeny opisują obecny ciemny wygląd, żeby widok mógł je czytać bez zmiany wyglądu.

**Contract**: W `:root` (blok `.dark` bez zmian), z komentarzem wskazującym `tokens.md` i paletę Tailwind 4.3.3:

| Token                                                                                                                                | Wartość                            | Odpowiada dziś     |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------ |
| `--background`                                                                                                                       | `#0a0e1a`                          | końce `bg-cosmic`  |
| `--background-mid` (nowy)                                                                                                            | `#0f1529`                          | środek `bg-cosmic` |
| `--foreground`, `--card-foreground`, `--popover-foreground`, `--primary-foreground`, `--secondary-foreground`, `--accent-foreground` | `oklch(1 0 0)`                     | `text-white`       |
| `--card`, `--muted`                                                                                                                  | `oklch(1 0 0 / 5%)`                | `bg-white/5`       |
| `--popover`                                                                                                                          | `#0f1529`                          |                    |
| `--border`, `--secondary`                                                                                                            | `oklch(1 0 0 / 10%)`               | `border-white/10`  |
| `--input`, `--accent`                                                                                                                | `oklch(1 0 0 / 20%)`               | `border-white/20`  |
| `--primary`                                                                                                                          | `oklch(55.8% 0.288 302.321)`       | `purple-600`       |
| `--muted-foreground`                                                                                                                 | `oklch(93.2% 0.032 255.585 / 70%)` | `blue-100/70`      |
| `--ring`                                                                                                                             | `oklch(71.4% 0.203 305.504)`       | `purple-400`       |
| `--link` (nowy)                                                                                                                      | `oklch(82.7% 0.119 306.383)`       | `purple-300`       |
| `--link-hover` (nowy)                                                                                                                | `oklch(94.6% 0.033 307.174)`       | `purple-100`       |
| `--title-from` (nowy)                                                                                                                | `oklch(88.2% 0.059 254.128)`       | `blue-200`         |
| `--title-to` (nowy)                                                                                                                  | `oklch(90.2% 0.063 306.703)`       | `purple-200`       |

`--destructive`, `--chart-*` i `--sidebar-*` bez zmian. `@theme inline` publikuje `--color-link`,
`--color-link-hover`, `--color-title-from` i `--color-title-to`. `@utility bg-cosmic` buduje gradient z
`--background` i `--background-mid`. `tokens.md` zawiera tę tabelę.

#### 5. Pełne krycie fokusu

**File**: `src/components/ui/button.tsx`, `src/styles/global.css`

**Intent**: Pierścień fokusu `Button` i domyślny obrys przeglądarki mają co najmniej 3:1 (C5).

**Contract**: W bazowych klasach `buttonVariants` `focus-visible:ring-ring/50` → `focus-visible:ring-ring`. W
`@layer base` `outline-ring/50` → `outline-ring`. Warianty `Button` bez innych zmian.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/before/` są zrzuty wszystkich pozycji z listy skryptu
- Skrypt po zmianie raportuje pierścień fokusu `Button` na `/auth/signin` bez przezroczystości

#### Manual Verification:

- `/`, `/planner` i `/auth/signin` przed i po różnią się tylko fokusem
- Fokus klawiatury jest dobrze widoczny na przycisku i na linku

**Implementation Note**: Po tej fazie i przejściu weryfikacji automatycznej zatrzymaj się na ręczne potwierdzenie,
zanim ruszy faza 2.

---

## Phase 2: Wspólny nagłówek i nowy widok

### Overview

Jeden nagłówek dla `/` i `PlannerLayout` oraz nowa treść strony startowej na tokenach (C1–C4).

### Changes Required:

#### 1. Wspólny nagłówek

**File**: `src/components/AppHeader.astro` (nowy)

**Intent**: Zastąpić dwa nagłówki jednym, wyrażonym tokenami, po polsku.

**Contract**: Prop `showBackLink?: boolean` (domyślnie `false`). Czyta `Astro.locals.user`. Układ i odstępy jak w
`PlannerLayout.astro:18-32`, klasy tokenów zamiast literałów (`border-border`, `bg-card`, `text-muted-foreground`,
`text-link`, `hover:text-link-hover`), więc na stronach planisty wygląda identycznie. Zawartość:

- `showBackLink`: link „← Panel planisty” do `/planner`;
- zalogowany: e-mail i formularz `POST /api/auth/signout` z `<button type="submit">` o tekście „Wyloguj się”;
- anonim: „Nie jesteś zalogowany” po lewej i link „Zaloguj się” do `/auth/signin` po prawej.

Linki i przycisk mają fokus z `--ring` w pełnym kryciu (`focus-visible:ring-3`, bez wartości arbitralnych),
widoczny też w trybie wysokiego kontrastu.

#### 2. Układ planisty

**File**: `src/layouts/PlannerLayout.astro`

**Intent**: Użyć wspólnego nagłówka bez zmiany wyglądu i zachowania stron.

**Contract**: `<header>` zastępuje `<AppHeader showBackLink={showBackLink} />`; propsy układu bez zmian (domyślnie
`showBackLink = true`).

#### 3. Widok strony startowej

**File**: `src/components/Welcome.astro`

**Intent**: Strona mówi, czym jest Shiftly, i nie proponuje logowania zalogowanym.

**Contract**: Kontener `bg-cosmic min-h-screen p-4 text-foreground` i `mx-auto w-full max-w-4xl`, w nim
`AppHeader`, potem `<main>`:

- `h1` „Shiftly” z gradientem `from-title-from to-title-to`;
- akapit „Grafiki pracy z kontrolą reguł czasu pracy.”;
- anonim: link do `/auth/signin` z klasami `buttonVariants({ size: "lg" })` o tekście „Zaloguj się” i pod nim „Konto
  zakłada zaproszenie od planisty.”;
- zalogowany (po przekierowaniach zostaje tylko konto bez roli): „Twoje konto nie ma przypisanej roli. Skontaktuj się
  z planistą.” bez przycisku logowania;
- trzy karty w obu wariantach, lista z `h2` w każdej, ikona z `lucide-react` (renderowana na serwerze,
  `aria-hidden`), klasy `border-border bg-card`, tekst `text-muted-foreground`:

| Tytuł              | Opis                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| Grafiki tygodnia   | Zmiany, wymagana obsada i przypisania pracowników, ręcznie lub z generatorem.                               |
| Reguły czasu pracy | Odpoczynek, godziny i norma sprawdzane na bieżąco. Shiftly ostrzega, ale nie gwarantuje zgodności z prawem. |
| Nieobecności       | Zwolnienia i wnioski urlopowe w jednym miejscu, a pracownik widzi swój grafik.                              |

Poświaty i pole gwiazd znikają. Karty to kolumna na telefonie i trzy kolumny od `sm`.

#### 4. Usunięcie starego nagłówka

**File**: `src/components/Topbar.astro`

**Intent**: Martwy duplikat po przejściu na `AppHeader`.

**Contract**: Plik usunięty; w `src/` nie ma importu `Topbar`.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- Skan literałów na `AppHeader.astro`, `Welcome.astro` i `index.astro` zwraca 0 linii
- W `src/` nie ma odwołań do `Topbar`

#### Manual Verification:

- `/` dla anonima i konta bez roli ma uzgodniony układ i treść, na desktopie i przy 390 px
- Nagłówek stron planisty wygląda jak przed zmianą

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie, zanim ruszy faza 3.

---

## Phase 3: Wejście na `/`

### Overview

Planista nie zatrzymuje się na stronie startowej (C1), a język i tytuł strony są poprawne (C2).

### Changes Required:

#### 1. Cel przekierowania ze strony startowej

**File**: `src/lib/services/access.ts`, `src/lib/services/access.test.ts`

**Intent**: Decyzja, dokąd `/` wysyła zalogowanego, jako czysta funkcja z testami.

**Contract**: `PLANNER_HOME = "/planner"` i `startPageRedirect(role: Role | null): string | null`: `employee` →
`EMPLOYEE_HOME`, `planner` → `PLANNER_HOME`, `null` → `null`. Testy dla czterech aktorów z `access.test.ts`.
`homePath` i `decideAccess` bez zmian.

#### 2. Middleware

**File**: `src/middleware.ts`

**Intent**: Przekierować planistę tak jak pracownika.

**Contract**: Dla `pathname === "/"` przekierowanie na wynik `startPageRedirect`, gdy nie jest `null`, przed renderem
strony. Komentarz przy warunku obejmuje obie role.

#### 3. Język i tytuł

**File**: `src/layouts/Layout.astro`, `src/pages/auth/signin.astro`, `src/pages/dashboard.astro`

**Intent**: `lang` zgadza się z językiem strony, a karta przeglądarki pokazuje nazwę aplikacji.

**Contract**: `Layout` ma prop `lang?: "pl" | "en"` (domyślnie `"pl"`) i domyślny `title` „Shiftly”. `signin.astro` i
`dashboard.astro` przekazują `lang="en"`.

#### 4. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Zablokować w CI nowe zachowanie i treść `/`.

**Contract**:

- anonim `GET /` (`:11087`): 200, w treści „Shiftly”, „Zaloguj się”, `lang="pl"` i `<title>Shiftly</title>`, bez
  „10x Astro Starter” i bez „Panel planisty”;
- anonim `GET /auth/signin`: 200 i `lang="en"`;
- konto bez roli po zalogowaniu: nowy krok `GET /` 200 z „nie ma przypisanej roli” i „Wyloguj się”, bez „Zaloguj
  się”;
- planista (`:11284`): `GET /` → 302 z `location: "/planner"`;
- logowanie planisty nadal odpowiada `location: "/"` (`:403` bez zmian).

#### 5. Opis w CLAUDE.md

**File**: `CLAUDE.md`

**Intent**: Dokumentacja zgadza się z zachowaniem.

**Contract**: Akapit „Where an employee lands (S-11)” mówi, że `/` z sesją wysyła pracownika na `/my-schedule`,
planistę na `/planner`, a konto bez roli widzi stronę z informacją. Zdanie o smoke teście w sekcji „Commands”
wymienia warianty strony startowej.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z nowymi przypadkami `startPageRedirect`
- `npm run lint`, `npx astro check` i `npm run build` przechodzą
- `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview`

#### Manual Verification:

- Planista po zalogowaniu i po wejściu na `/` ląduje na `/planner`
- Po wylogowaniu `/` pokazuje wariant anonimowy, a karta przeglądarki ma tytuł „Shiftly”

**Implementation Note**: `npm run smoke` wymaga aktualnych migracji w lokalnej bazie. Jeśli brakuje którejś, zapytaj
przed `npx supabase migration up`. Po fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Stany, bramka i zabezpieczenie

### Overview

Dowód dla każdego z siedmiu stanów, test blokujący literały i reguła dla kolejnego agenta.

### Changes Required:

#### 1. Zrzuty „po”

**File**: `context/changes/start-page-ui/screenshots/after/`

**Intent**: Pokazać końcowy widok i jego stany.

**Contract**: Pełna lista skryptu oraz `anon-config-error` (1280 i 390): `/` uruchomione bez `.dev.vars`, po czym
plik wraca na miejsce.

#### 2. Macierz stanów

**File**: `context/changes/start-page-ui/visual-gate.md`

**Intent**: Każdy stan pokazany albo oznaczony jako N/A z powodem.

**Contract**: Tabela: stan, wynik, plik zrzutu albo powód. `default`, `hover`, `focus-visible` i `error` (baner
konfiguracji) mają zrzuty; `disabled` (brak wyłączanych kontrolek), `empty` (strona nie czyta danych) i `loading`
(render po stronie serwera, brak wysp) są N/A.

#### 3. Test-strażnik

**File**: `src/lib/ui-guard.test.ts` (nowy)

**Intent**: Nieudany test w CI zamiast reguły, o której agent może zapomnieć.

**Contract**: Czyta przez `?raw` pliki oczyszczone: `components/AppHeader.astro`, `components/Welcome.astro`,
`pages/index.astro`. Dla każdego oczekuje pustej listy trafień; komunikat porażki podaje numery linii. Wzorzec (ze
skanu `/10x-ui`):

```
/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(|-\[[0-9.]+(px|rem)\]|\b(bg|text|border|ring|outline|from|via|to|fill|stroke|shadow|divide)-(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/
```

#### 4. Reguła dla agenta

**File**: `CLAUDE.md`, `AGENTS.md`

**Intent**: Kolejny agent wie, gdzie są tokeny i komponenty.

**Contract**: W `CLAUDE.md`, w „Key conventions” (poza blokiem `<!-- BEGIN @przeprogramowani/10x-cli -->`): wartości
tokenów w `:root` w `src/styles/global.css`, publikacja w `@theme inline`, aplikacja jest ciemna i nie używa klasy
`.dark`; przed utworzeniem komponentu sprawdź `src/components/ui`, brakujący dodaj przez
`npx shadcn@latest add <name>`; w widokach bez literalnych kolorów i wartości arbitralnych; oczyszczony widok dopisz
do `ui-guard.test.ts`; bramka wizualna to `scripts/start-page-shots.mjs`. W `AGENTS.md` jedno zdanie w „Coding
Style” odsyłające do tej reguły.

### Success Criteria:

#### Automated Verification:

- Test-strażnik przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta)
- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A

#### Manual Verification:

- W `visual-gate.md` każdy z siedmiu stanów jest pokazany albo oznaczony N/A z powodem
- Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i wskazuje tokeny, komponenty, strażnika i bramkę

**Implementation Note**: Po tej fazie zmiana idzie do `/10x-impl-review`.

---

## Testing Strategy

### Unit Tests:

- `startPageRedirect` dla anonima, konta bez roli, pracownika i planisty.
- Test-strażnik literałów na trzech plikach widoku.

### Integration Tests:

- `npm run smoke`: trzy warianty `/`, nowy krok konta bez roli, przekierowania obu ról, `lang`, oraz istniejące kroki
  stron planisty i pracownika, które przechodzą przez wspólny nagłówek.

### Manual Testing Steps:

1. Otwórz `/` bez sesji na desktopie i przy 390 px; przejdź klawiszem Tab przez wszystkie kontrolki.
2. Zaloguj się jako planista; sprawdź, że lądujesz na `/planner`, i wejdź ręcznie na `/`.
3. Zaloguj się kontem bez roli; sprawdź komunikat i wylogowanie.
4. Na stronie planisty i pracownika sprawdź nagłówek i „← Panel planisty”.
5. Sprawdź fokus na formularzu z innego widoku (np. logowanie i dodawanie zmiany).

## Performance Considerations

Bez nowego JavaScriptu po stronie klienta: nagłówek i widok to komponenty Astro, ikony renderują się na serwerze.
Przekierowanie planisty to jedna dodatkowa odpowiedź 302 po logowaniu.

## Migration Notes

Bez migracji bazy i bez nowych zmiennych środowiskowych. Wdrożenie jak zwykle (`npx wrangler deploy`). Planista z
zakładką na `/` trafia na `/planner`.

## References

- Badanie i zarzuty: `context/changes/start-page-ui/research.md`
- Decyzje i kontekst: `context/changes/start-page-ui/change.md`
- Wzorzec przekierowania pracownika: `src/middleware.ts:29-31`
- Wzorzec nagłówka: `src/layouts/PlannerLayout.astro:18-32`
- Wzorzec przygotowania kont lokalnych: `scripts/smoke.mjs:385-396`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Baza, tokeny i fokus

#### Automated

- [x] 1.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — b83938a
- [x] 1.2 W `screenshots/before/` są zrzuty wszystkich pozycji z listy skryptu — b83938a
- [x] 1.3 Skrypt po zmianie raportuje pierścień fokusu `Button` na `/auth/signin` bez przezroczystości — b83938a

#### Manual

- [x] 1.4 `/`, `/planner` i `/auth/signin` przed i po różnią się tylko fokusem — b83938a
- [x] 1.5 Fokus klawiatury jest dobrze widoczny na przycisku i na linku — b83938a

### Phase 2: Wspólny nagłówek i nowy widok

#### Automated

- [x] 2.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 208aa32
- [x] 2.2 Skan literałów na `AppHeader.astro`, `Welcome.astro` i `index.astro` zwraca 0 linii — 208aa32
- [x] 2.3 W `src/` nie ma odwołań do `Topbar` — 208aa32

#### Manual

- [x] 2.4 `/` dla anonima i konta bez roli ma uzgodniony układ i treść, na desktopie i przy 390 px — 208aa32
- [x] 2.5 Nagłówek stron planisty wygląda jak przed zmianą — 208aa32

### Phase 3: Wejście na `/`

#### Automated

- [x] 3.1 `npm test` przechodzi z nowymi przypadkami `startPageRedirect` — e45f7ab
- [x] 3.2 `npm run lint`, `npx astro check` i `npm run build` przechodzą — e45f7ab
- [x] 3.3 `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview` — e45f7ab

#### Manual

- [x] 3.4 Planista po zalogowaniu i po wejściu na `/` ląduje na `/planner` — e45f7ab
- [x] 3.5 Po wylogowaniu `/` pokazuje wariant anonimowy, a karta przeglądarki ma tytuł „Shiftly” — e45f7ab

### Phase 4: Stany, bramka i zabezpieczenie

#### Automated

- [x] 4.1 Test-strażnik przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta) — a12f06b
- [x] 4.2 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — a12f06b
- [x] 4.3 W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A — a12f06b

#### Manual

- [x] 4.4 W `visual-gate.md` każdy z siedmiu stanów jest pokazany albo oznaczony N/A z powodem — a12f06b
- [x] 4.5 Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i wskazuje tokeny, komponenty, strażnika i bramkę — a12f06b
