# Bramka wizualna: `/auth/signin` i `/auth/set-password`

Zrzuty są w `screenshots/after/`, punkt odniesienia sprzed zmiany w `screenshots/before/`. Szerokości: 1280 i 390;
stany poza domyślnym i błędem serwera logowania tylko przy 1280. Przeglądarka: Edge bez okna.

## Macierz stanów

| Stan          | `/auth/signin`                                                                              | `/auth/set-password`                                                     |
| ------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| default       | `signin-default-1280.png`, `signin-default-390.png`                                         | `setpassword-default-1280.png`, `setpassword-default-390.png`            |
| hover         | `signin-hover-1..3.png`: przełącznik hasła, przycisk, link „← Strona główna”                | `setpassword-hover-1..2.png`: przycisk, link                             |
| focus-visible | `signin-focus-1..5.png` i `signin-forced-focus-1..5.png`: pola, przełącznik, przycisk, link | `setpassword-focus-1..4.png` i `setpassword-forced-focus-1..4.png`       |
| disabled      | `signin-loading-1280.png`: przycisk wyłączony w trakcie wysyłania                           | `setpassword-loading-1280.png`                                           |
| error         | `signin-error-1280.png`, `signin-error-390.png` (serwer), `signin-validation-1280.png`      | `setpassword-error-1280.png` (serwer), `setpassword-validation-1280.png` |
| empty         | N/A: strona nie czyta danych                                                                | N/A: strona nie czyta danych                                             |
| loading       | `signin-loading-1280.png`: „Logowanie...” ze spinnerem                                      | `setpassword-loading-1280.png`: „Zapisywanie...”                         |

Hover zmienia: przełącznik hasła z `muted-foreground` na `foreground`; przycisk na `primary` 90% (delikatne
przyciemnienie); link na `link-hover` z podkreśleniem. Fokus to pierścień z `--ring`, a w `forced-colors` obrys 2 px
w kolorze systemu na każdym przystanku.

Default: obie strony po polsku, na wspólnej karcie. Błąd: komunikat serwera w ramce `destructive-surface` nad
przyciskiem, błędy pól czerwonym tekstem pod polami.

Pozostałe widoki stron: `setpassword-rules-1280.png` (spełnione reguły, różne hasła),
`setpassword-signedin-1280.png` (ostrzeżenie o otwartej sesji), `setpassword-invalid-1280.png` (nieprawidłowy link).

Wpływ wspólnych pól na formularz planisty: `planner-shift-form-1280.png`, `planner-shift-form-390.png`,
`planner-shift-form-errors-1280.png`.

## Czego bramka nie obejmuje

- Stany wysyłania są wymuszone w przeglądarce: logowanie zatrzymuje wysłanie w oknie, a `set-password` dostaje
  podstawiony `fetch`. Prawdziwe wysłanie logowania sprawdzono osobno w fazie 4.
- Błąd `set-password` to też podstawiona odpowiedź, a nie odpowiedź aplikacji.
- Odblokowanie przycisku na stronie przywróconej z pamięci przeglądarki sprawdzono tylko symulacją zdarzenia
  `pageshow`; w użytej przeglądarce „Wstecz” ładuje stronę od nowa.
- Komunikatów `rate_limited`, `not_configured` i `failed` nie ma na zrzutach; pilnują ich testy `sign-in.test.ts`.
- Z pięciu formularzy z `FormField` poza logowaniem i `set-password` na zrzutach jest tylko dodawanie zmiany.
- Formularzy pracownika, nieobecności i własnej nieobecności, przeniesionych na tokeny po przeglądzie, nie ma na
  zrzutach w repozytorium.
- Baner braku konfiguracji ma własne kolory (`Banner.astro`), poza zakresem.
- Firefox nie był sprawdzany.

## Jak powtórzyć

1. `npm run build`, potem `npm run preview`.
2. Ustaw `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` wartościami lokalnego stacku (`npx supabase status -o env`).
3. `node scripts/start-page-shots.mjs --only auth --out context/changes/signin-page-ui/screenshots/after`.
