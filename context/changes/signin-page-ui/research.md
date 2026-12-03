---
date: 2026-12-03T17:46:57+01:00
researcher: Claude Code
git_commit: 878ff6d9b5590e3d26c981a26ec2a14162ee8941
branch: worktree-signin-page-ui
repository: mactocz/astro
topic: "Audyt UI widoku /auth/signin w dwóch kierunkach"
tags: [research, codebase, ui, design-tokens, signin, accessibility]
status: complete
last_updated: 2026-12-03
last_updated_by: Claude Code
last_updated_note: "Decyzje autora w pytaniach 1-4 i ich skutki; otwarte zostaje pytanie 5"
---

# Research: Audyt UI widoku `/auth/signin`

**Date**: 2026-12-03T17:46:57+01:00
**Researcher**: Claude Code
**Git Commit**: 878ff6d9b5590e3d26c981a26ec2a14162ee8941 (`src/` i `scripts/` bez różnic wobec `master`)
**Branch**: worktree-signin-page-ui
**Repository**: mactocz/astro

## Research Question

Audyt UI widoku `/auth/signin` w dwóch kierunkach (źródło → widoki, widok → źródło). Wynik: 3–5 zarzutów pod
`## Charges`, każdy z plik:linia i jednym zdaniem o wpływie na użytkownika.

## Summary

Pięć zarzutów. Dwa dotyczą zachowania (tekst błędu sterowany z adresu, martwy stan ładowania), jeden dostępności
(brak fokusu pól w `forced-colors`), jeden treści i punktu wejścia (angielska strona bez wyjścia), jeden kontraktu
wyglądu (literały i powielona karta). Widok czyta z tokenów jedną klasę, `bg-cosmic`, a z `components/ui` bierze
`Button` i nadpisuje jego kolory.

Zachowanie sprawdzono 2026-12-03 w Edge bez okna przeciw `npm run preview` na lokalnym Supabase (build z `413a283`,
w `src/`, `scripts/` i plikach pakietów bez różnic wobec tego commita).

## Charges

### C1 — Komunikat błędu pochodzi z adresu (przypadkowa architektura)

- **Gdzie:** `src/pages/auth/signin.astro:5,14`, `src/pages/api/auth/signin.ts:12,17`,
  `src/components/auth/ServerError.tsx:11-16`.
- **Wpływ:** ktoś może wysłać link, po którym aplikacja pokaże w swoim polu błędu dowolny tekst (przynęta na
  phishing), a osoba z błędnym hasłem dostaje komunikat po angielsku i musi wpisać e-mail od nowa.
- **Dowód:** adres z `?error=Konto zablokowane. Zadzwoń pod 000 000 000, aby je odblokować.` pokazał to zdanie w
  polu błędu (1280 i 390). Błędne logowanie odpowiada `302 /auth/signin?error=Invalid%20login%20credentials`. To nie
  XSS: React escapuje tekst. Utrata e-maila wynika z kodu: pole startuje od `useState("")`
  (`SignInForm.tsx:13`), a przekierowanie niesie sam `error`.

### C2 — Stan ładowania i `disabled` nigdy się nie pokazują (przypadkowa architektura)

- **Gdzie:** `src/components/auth/SubmitButton.tsx:12,17,20-24`, `src/components/auth/SignInForm.tsx:43`.
- **Wpływ:** po kliknięciu nic się nie zmienia, więc użytkownik nie wie, czy logowanie trwa, i może kliknąć ponownie.
- **Dowód:** formularz skierowany na serwer odpowiadający po 6 s: po 100, 1000 i 3000 ms przycisk miał „Sign in” i
  `disabled=false`. W `react-dom` 19.3.0 (`cjs/react-dom-client.development.js:20760-20792`) stan `pending` startuje,
  gdy `action` formularza jest funkcją albo gdy wysłanie zostało anulowane wewnątrz przejścia; tu `action` to napis, a
  poprawnego formularza nic nie anuluje.

### C3 — Pola nie pokazują fokusu w `forced-colors` (dostępność)

- **Gdzie:** `src/components/auth/FormField.tsx:6,81`, `src/components/auth/PasswordToggle.tsx:11-16`,
  `src/components/auth/SignInForm.tsx:44-78`.
- **Wpływ:** ktoś, kto używa trybu wysokiego kontrastu i klawiatury, nie widzi, w którym polu jest.
- **Dowód:** przy emulacji `forced-colors` pola `#email` i `#password` mają `outline-style: none` i `box-shadow: none`;
  w zwykłym trybie mają pierścień 2 px. Łamie to regułę z `context/foundation/lessons.md`.
- **W tym samym miejscu:** przełącznik hasła nie ma własnego stylu fokusu (zostaje domyślny obrys przeglądarki), a
  jego pole to 16×16 px (wynika z klas, nie mierzone). `SignInForm` nie przekazuje `autoComplete`, choć `FormField`
  go obsługuje (`FormField.tsx:74`), więc pola nie mają atrybutu `autocomplete`.

### C4 — Angielska strona bez wyjścia (przypadkowa architektura)

- **Gdzie:** `src/pages/auth/signin.astro:8,12`, `src/components/auth/SignInForm.tsx:21,23,26,47,53,60,67,82-83`,
  `src/components/auth/PasswordToggle.tsx:14`.
- **Wpływ:** z polskich stron trafia się na angielską, nie ma jak z niej wrócić, a osoba, która zapomniała hasła, nie
  dowiaduje się, co zrobić.
- **Dowód:** strona nie ma żadnego `a[href]`. Prowadzą na nią polskie „Zaloguj się” (`AppHeader.astro:36`,
  `Welcome.astro:48`, `access-denied.astro:51`), a siostrzana `/auth/set-password` jest po polsku. PRD
  (`context/foundation/prd.md:139`): samodzielnego resetu nie ma, nowy link wysyła planista.

### C5 — Literały zamiast tokenów i powielona karta (brakujące tokeny, brakujący komponent)

- **Gdzie:** `signin.astro:10-11`, `FormField.tsx:6,56,60,81,82,88`, `PasswordToggle.tsx:13`,
  `SubmitButton.tsx:18,22`, `ServerError.tsx:13`.
- **Wpływ:** tekst zastępczy i ikony są słabo widoczne (3,05:1), a każda zmiana wyglądu wymaga poprawek w kilku
  kopiach.
- **Dowód:** wzorzec `src/lib/ui-guard.test.ts` łapie 12 linii w pięciu plikach (`SignInForm.tsx`: 0), a skan
  `/10x-ui` 25 trafień w 12 liniach, tyle samo w każdym pliku. `SubmitButton.tsx:18` nadpisuje kolory
  `Button`; to samo nadpisanie ma `SetPasswordForm.tsx:99`. Klasy karty i tytułu z `signin.astro:10-11` powtarzają
  się w `set-password.astro:20,23`.

## Detailed Findings

### Źródło → widok

- Wartości są w `:root` w `src/styles/global.css` i publikowane przez `@theme inline`. `--destructive` ma tam wciąż
  wartość z jasnego motywu (`global.css:29`); blok `.dark`, którego aplikacja nie używa, ma jaśniejszą czerwień
  (`:67`, ta sama liczba co `red-400`).
- `src/components/ui` ma `button.tsx` (i `LibBadge.astro`); nie ma komponentu pola, etykiety, karty ani komunikatu.
- W plikach widoku jedyne odwołania do systemu to `bg-cosmic` (`signin.astro:9`) i import `Button`
  (`SubmitButton.tsx:3`).
- Reguły dla agenta: „Design tokens (UI)” w `CLAUDE.md`, punkt w „Coding Style” w `AGENTS.md` i `lessons.md`. W
  przejrzanych `CLAUDE.md` i `AGENTS.md` nie ma instrukcji zachęcającej do wartości jednorazowych.

### Widok → źródło

| Literał dziś                                   | Gdzie                                       | Czym pokryć                                                      | Co się zmieni w wyglądzie                |
| ---------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| `border-white/10 bg-white/10 text-white`       | `signin.astro:10`                           | `border-border bg-secondary text-foreground`                     | nic (`bg-card` to 5%, byłby ciemniejszy) |
| `from-blue-200 to-purple-200`                  | `signin.astro:11`                           | `from-title-from to-title-to`                                    | nic                                      |
| `bg-white/10 text-white placeholder-white/40`  | `FormField.tsx:6`                           | `bg-secondary text-foreground placeholder:text-muted-foreground` | tekst zastępczy jaśniejszy               |
| `[color-scheme:dark]`                          | `FormField.tsx:6`                           | `scheme-dark` (jest w Tailwind 4.3.3)                            | nic                                      |
| `text-blue-100/80`                             | `FormField.tsx:56`                          | `text-muted-foreground`                                          | etykieta trochę ciemniejsza              |
| `text-white/40`, `hover:text-white/70`         | `FormField.tsx:60`, `PasswordToggle.tsx:13` | `text-muted-foreground`, `hover:text-foreground`                 | ikony jaśniejsze                         |
| `border-white/20 focus:ring-purple-400`        | `FormField.tsx:81`                          | `border-input`, `ring-ring`                                      | nic                                      |
| `border-red-400/60 focus:ring-red-400`         | `FormField.tsx:81`                          | `destructive` po zmianie jego wartości                           | zależy od wartości                       |
| `bg-white/5 text-white/60` (tylko odczyt)      | `FormField.tsx:82`                          | `bg-muted text-muted-foreground`                                 | tekst nieco inny; nie występuje tu       |
| `text-red-300`                                 | `FormField.tsx:88`, `ServerError.tsx:13`    | token tekstu błędu                                               | zależy od wartości                       |
| `border-red-500/30 bg-red-900/30`              | `ServerError.tsx:13`                        | `destructive` z przezroczystością                                | inny odcień tła i ramki                  |
| `bg-purple-600 text-white hover:bg-purple-500` | `SubmitButton.tsx:18`                       | usunąć: wariant domyślny `Button` to `primary`                   | hover ciemnieje zamiast jaśnieć          |
| `border-white/30 border-t-white`               | `SubmitButton.tsx:22`                       | `border-primary-foreground/30 border-t-primary-foreground`       | nic                                      |

### Kontrasty (wyliczone, nie mierzone)

Złożenie alfa w sRGB; karta to biel 10% na `#0f1529`, pole to biel 10% na karcie.

| Para                                              | Kontrast |
| ------------------------------------------------- | -------- |
| tekst błędu dziś (`red-300`) na karcie            | 7,18     |
| tekst błędu dziś w ramce błędu serwera            | 7,00     |
| `--destructive` z `:root` na karcie               | 2,89     |
| `--destructive` z `.dark` (`red-400`) na karcie   | 4,77     |
| etykieta dziś (`blue-100/80`) na karcie           | 7,82     |
| `--muted-foreground` na karcie                    | 6,37     |
| tekst zastępczy i ikony dziś (`white/40`) na polu | 3,05     |
| `--muted-foreground` na polu                      | 5,00     |

### Pozostałe obserwacje (bez zarzutu)

- Zalogowany użytkownik widzi na `/auth/signin` pusty formularz: ścieżka jest publiczna (`access.ts:18`),
  middleware przekierowuje z sesją tylko z `/` (`middleware.ts:29-32`), a strona nie czyta `Astro.locals.user`.
- `signin.ts:7-8` bierze pola formularza bez walidacji, choć `CLAUDE.md` każe walidować wejście tras przez zod. To
  nie jest sprawa UI.
- Błąd braku konfiguracji ma ten sam kanał co błąd logowania (`signin.ts:12`).

### Zasięg poza widokiem

- `FormField` importuje 6 innych komponentów: `AbsenceForm`, `OwnAbsenceForm`, `SetPasswordForm`, `EmployeeForm`,
  `ScheduleForm`, `ShiftForm`.
- `ServerError` importuje 11 innych: te sześć oraz `ApprovalSection`, `AssignmentGrid`, `GenerationSection`,
  `VersionActions`, `ViolationList`.
- `SubmitButton` i `PasswordToggle` importuje w `src/` tylko `SignInForm`.
- Po dopisaniu `FormField.tsx` do strażnika oblałby on także `[color-scheme:dark]` (`FormField.tsx:6`), nie tylko
  kolory.

### Ograniczenia dla planu

- `scripts/smoke.mjs:11100` oczekuje `lang="en"` na `/auth/signin`.
- `scripts/smoke.mjs:11200,12611` oczekują przekierowania zaczynającego się od `/auth/signin?error=`, a
  `scripts/start-page-shots.mjs:125` uznaje `error=` w adresie za nieudane logowanie.
- Nazwy pól `email` i `password` wysyła formularz (`FormField.tsx:63`) i czyta trasa (`signin.ts:7-8`).
- Kod błędu jest dostępny: lokalny Auth odpowiada na nieznane konto `400` z `error_code: invalid_credentials`, a
  `@supabase/auth-js` 2.116.0 ma ten kod w typie `ErrorCode`.

## Code References

- `src/pages/auth/signin.astro:1-17` — cały widok: karta, tytuł, `?error=`.
- `src/components/auth/SignInForm.tsx:18-40` — walidacja po angielsku; `:42-85` — formularz z natywnym `POST`.
- `src/components/auth/FormField.tsx:5-6,78-92` — klasy pola, fokus i błąd pola.
- `src/components/auth/SubmitButton.tsx:11-32` — `useFormStatus` i nadpisane kolory.
- `src/pages/api/auth/signin.ts:5-22` — logowanie i przekierowania z tekstem błędu.
- `src/components/auth/SetPasswordForm.tsx:96-101` — wzorzec stanu `pending` w tym repozytorium.
- `src/styles/global.css:29` — `--destructive`.

## Architecture Insights

- `FormField` i `ServerError` leżą w `components/auth`, a służą formularzom całej aplikacji: to faktyczne
  komponenty wspólne.
- Strony logowania i ustawiania hasła to dwie kopie jednej karty; komponent karty lub układ zmieniłby obie.
- Formularze aplikacji z `fetch` trzymają `pending` we własnym stanie; logowanie jest natywnym `POST`, więc stan
  trzeba ustawić przy wysłaniu. Po powrocie przyciskiem „Wstecz” z pamięci podręcznej przeglądarki mógłby zostać
  włączony: do sprawdzenia przy wdrożeniu (nie badane).
- `AppHeader` na tej stronie proponowałby „Zaloguj się” prowadzące na nią samą.

## Historical Context (from prior changes)

- `context/archive/2026-10-21-employee-roster/plan.md:13` — „`useFormStatus` działa tylko z akcją formularza, nie z
  `fetch`”: potwierdzone, i dotyczy też natywnego `POST` (C2).
- `context/archive/2026-10-21-employee-roster/plan-brief.md:27` — formularze danych wybrały `fetch`, bo przekierowanie
  z `?error=` gubi dane i wystawia je w adresie; logowanie zostało przy przekierowaniu.
- `context/archive/2026-10-20-role-based-access/plan.md:167` — błędne hasło ma dawać `302` na `/auth/signin?error=`:
  nadal obowiązuje w smoke teście.
- `context/changes/start-page-ui/plan.md:57,62` — tłumaczenie `/auth/signin` i przekierowanie zalogowanych z tej
  strony świadomie odłożone.

## Related Research

- `context/changes/start-page-ui/research.md` — tokeny, fokus `Button`, pierwsze oczyszczone widoki.

## Decyzje po badaniu (2026-12-03, odpowiedzi autora)

1. **Zalogowany jest przekierowywany z `/auth/signin`.**
2. **`FormField` i `ServerError` przechodzą na tokeny w tej zmianie**, razem z 6 i 11 miejscami, które je importują.
3. **`/auth/set-password` wchodzi w zakres.**
4. **Token błędu dostaje wartość `red-400`** (`--destructive` w `:root`).

### Co z tych decyzji wynika dla planu

- **Przekierowanie:** link „Zaloguj się” na stronie braku dostępu widzi tylko niezalogowany
  (`access-denied.astro:44-52`), a zalogowany ma tam „Wyloguj się” (`:35-42`), więc przekierowanie nie odcina tej
  drogi. Zmiana konta wymaga wtedy najpierw wylogowania. Dla roli planisty i pracownika celem może być wynik
  `startPageRedirect`; dla konta bez roli zwraca on `null`. Założenie do potwierdzenia w planie: takie konto trafia na
  `/`, gdzie widzi komunikat i „Wyloguj się”.
- **Ramka błędu serwera:** `red-400` jako tekst na karcie logowania (biel 10%) ma 4,77:1 bez wypełnienia i 4,65:1 w
  dzisiejszej ramce (`red-900` 30%), ale 4,20:1 w ramce `destructive/10` i 3,62:1 w `destructive/20`. Ramka
  podbarwiona samym `destructive` spadłaby więc poniżej 4,5:1. Na karcie z bielą 5% te same cztery warianty mają
  5,54, 5,18, 4,88 i 4,17.
- **Wygląd innych formularzy:** tekst błędu ściemnieje z `red-300` na `red-400`, etykiety lekko ściemnieją, a ikony i
  tekst zastępczy zjaśnieją.
- **Wariant `destructive` przycisku:** miałby biały tekst na `red-400` (2,89:1). W `src/` nie ma dziś
  `variant="destructive"`.
- **`/auth/set-password`:** poza kartą i przyciskiem ma kolory, dla których nie ma tokenów: ostrzeżenie `amber`
  (`set-password.astro:27`) i spełnione reguły hasła `green` (`SetPasswordForm.tsx:41,65`). Potrzebne będą tokeny
  ostrzeżenia i powodzenia. Strażnik łapie dziś 5 linii w `set-password.astro` i 4 w `SetPasswordForm.tsx`.

## Open Questions

5. Co strona mówi planiście, który zapomniał hasła? PRD opisuje link od planisty dla pracownika, a dla samego
   planisty drogi w aplikacji nie znalazłem (`src/pages/api/auth/` ma `signin`, `signout`, `set-password`).
