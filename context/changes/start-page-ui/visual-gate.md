# Bramka wizualna: `/`

Zrzuty są w `screenshots/after/`, punkt odniesienia sprzed zmiany w `screenshots/before/`. Szerokości: 1280 i 390;
hover i fokus tylko przy 1280. Przeglądarka: Edge bez okna.

## Macierz stanów

| Stan          | Wynik    | Dowód albo powód                                                                                                                                                                                  |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| default       | pokazany | Anonim: `anon-home-1280.png`, `anon-home-390.png`. Konto bez roli: `norole-home-1280.png`, `norole-home-390.png`                                                                                  |
| hover         | pokazany | `anon-home-hover-1.png` (link w nagłówku: `link-hover` i podkreślenie), `anon-home-hover-2.png` (przycisk: `primary` na 90%, delikatne przyciemnienie), `norole-home-hover-1.png` („Wyloguj się”) |
| focus-visible | pokazany | `anon-home-focus-1.png`, `anon-home-focus-2.png`, `norole-home-focus-1.png`: pierścień 3 px z `--ring` bez przezroczystości. `anon-signin-focus.png`: ten sam pierścień na `Button` poza `/`      |
| disabled      | N/A      | Na `/` nie ma kontrolki, która bywa wyłączona: są dwa linki „Zaloguj się” (anonim) albo przycisk „Wyloguj się” (konto bez roli)                                                                   |
| error         | pokazany | `anon-config-error-1280.png`, `anon-config-error-390.png`: baner „Uwaga:” przy braku konfiguracji Supabase                                                                                        |
| empty         | N/A      | Strona nie czyta danych, więc nie ma czego pokazać jako pustego                                                                                                                                   |
| loading       | N/A      | Strona renderuje się w całości na serwerze, bez wysp i bez żądań z przeglądarki                                                                                                                   |

Poza macierzą: `planner-home-1280.png` pokazuje, że planista wchodzący na `/` kończy na `/planner`, a
`planner-panel-1280.png` i `planner-panel-390.png` pokazują wspólny nagłówek na stronie planisty.

## Czego bramka nie obejmuje

- Baner błędu to `Banner.astro`, wspólny dla wszystkich stron, z kolorami wpisanymi na sztywno, nie z tokenu
  `destructive`. Plan zostawia go poza zakresem. Komunikat niesie słowo „Uwaga:”, nie sam kolor.
- W stanie błędu strona nadal proponuje „Zaloguj się”, choć logowanie wtedy nie działa.
- Tryb wysokiego kontrastu sprawdzono w fazie 2 na tym samym nagłówku na stronie planisty (zostaje obrys 2 px), nie
  na zrzutach z tego katalogu.
- Firefox nie był sprawdzany.

## Jak powtórzyć

1. `npm run build`, potem `npm run preview`.
2. Ustaw `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` wartościami lokalnego stacku (`npx supabase status -o env`) i
   uruchom `node scripts/start-page-shots.mjs --out context/changes/start-page-ui/screenshots/after`.
3. Stan błędu: odłóż `.dev.vars` poza katalog projektu i zbuduj od nowa (build kopiuje ten plik do `dist/server/`).
   Uruchom `preview` i skrypt bez zmiennych Supabase do katalogu tymczasowego, a jego `anon-home-1280.png` i
   `anon-home-390.png` skopiuj jako `anon-config-error-*.png`. Przywróć `.dev.vars` i zbuduj jeszcze raz.
