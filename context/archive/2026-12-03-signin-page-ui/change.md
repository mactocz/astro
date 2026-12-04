---
change_id: signin-page-ui
title: Signin page ui
status: archived
created: 2026-12-03
updated: 2026-12-04
archived_at: 2026-12-04T07:05:13Z
---

## Notes

Zmiana wizualna prowadzona przez `/10x-ui`: audyt i poprawa jednego widoku.

- **Widok:** `/auth/signin` (`src/pages/auth/signin.astro`, `src/components/auth/SignInForm.tsx` z `FormField`,
  `PasswordToggle`, `SubmitButton` i `ServerError`).
- **Źródło tokenów:** `src/styles/global.css` (`:root`, `@theme inline`). **Komponenty:** `src/components/ui` (dziś
  tylko `button.tsx`).
- **Wariant kontraktu:** istniejący system projektowy (wprowadzony w zmianie `start-page-ui`): rozszerzamy go. Reguła
  „Design tokens (UI)” w `CLAUDE.md`, strażnik `src/lib/ui-guard.test.ts`, bramka `scripts/start-page-shots.mjs`. W
  `context/foundation/lessons.md` jest reguła o fokusie w `forced-colors`.

### Pytanie badawcze

Audyt UI widoku `/auth/signin` w dwóch kierunkach (źródło → widoki, widok → źródło). Wynik: 3–5 zarzutów pod
`## Charges` w `research.md`, każdy z plik:linia i jednym zdaniem o wpływie na użytkownika.

### Kandydaci z audytu wstępnego (2026-12-03, do weryfikacji)

Uporządkowane od największego wpływu. Punkty 1–3 sprawdzono w Edge bez okna na lokalnym `preview`.

1. **Tekst błędu pochodzi z adresu:** `signin.astro:5` czyta `?error=` i pokazuje go w polu błędu, więc każdy może
   zrobić link z dowolnym komunikatem w imieniu aplikacji (nie XSS, React escapuje). Zwykły błąd to surowe angielskie
   `error.message` z Supabase (`src/pages/api/auth/signin.ts:12,17`, np. „Invalid login credentials”).
2. **Stan ładowania i `disabled` nigdy się nie pokazują:** `SubmitButton.tsx:12` używa `useFormStatus`, a formularz
   wysyła się natywnie (`SignInForm.tsx:43`). Przez 6 s wysyłania przycisk miał „Sign in” i `disabled=false`.
3. **Brak fokusu w `forced-colors`:** `FormField.tsx:6` ma `focus:outline-none` i pierścień; oba pola mają wtedy
   `outline: none` i `box-shadow: none`. `PasswordToggle.tsx:13` nie ma własnego stylu fokusu.
4. **Angielska strona bez wyjścia:** `signin.astro:8-12`, `SignInForm.tsx:20-26,47-83`; 0 linków na stronie, nic o
   zapomnianym haśle (link resetujący wysyła planista).
5. **Literały zamiast tokenów:** `signin.astro` (karta, tytuł), `FormField.tsx:6,56,60,81-90`,
   `PasswordToggle.tsx:13`, `ServerError.tsx:13` i `SubmitButton.tsx:18`, który nadpisuje kolory `Button`.

Skan wartości zakodowanych na sztywno przed zmianą (trafienia / linie): `signin.astro` 5/2, `FormField.tsx` 11/6,
`PasswordToggle.tsx` 2/1, `SubmitButton.tsx` 4/2, `ServerError.tsx` 3/1, `SignInForm.tsx` 0; razem 25/12 i jedna klasa
tokenu (`bg-cosmic`).

### Do sprawdzenia

- Zasięg poza widokiem: `FormField` importuje 6 innych formularzy, a `ServerError` 11 innych komponentów.
  `SubmitButton` i `PasswordToggle` są używane tylko przez `SignInForm`.
- `--destructive` ma wartość z jasnego motywu: jako mały tekst na karcie formularza około 2,89:1 (wyliczone), więc
  przejście na token bez zmiany wartości pogorszy czytelność błędów.
- `scripts/smoke.mjs:11100` oczekuje `lang="en"` na `/auth/signin`, a `:11200` i `:12611` przekierowania
  zaczynającego się od `/auth/signin?error=`.
- `/auth/set-password` używa `FormField` i `ServerError`: czy zmiana ich nie zepsuje.

### Rozstrzygnięte po badaniu (2026-12-03)

- Zalogowany użytkownik jest przekierowywany z `/auth/signin`.
- Zmiany we wspólnych `FormField` i `ServerError` wchodzą do tej zmiany.
- Zakres obejmuje też `/auth/set-password` (wyjątek od „jednego widoku na zmianę”).
- Token błędu (`--destructive`) dostaje wartość `red-400`.
- `/dashboard` i teksty spoza tych dwóch widoków zostają poza zakresem.

Skutki tych decyzji i otwarte pytanie o planistę z zapomnianym hasłem: `research.md`.
