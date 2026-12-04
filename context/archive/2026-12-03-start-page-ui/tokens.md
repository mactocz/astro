# Tokeny

Wartości w `:root` w `src/styles/global.css`, publikowane jako klasy przez `@theme inline`. Odwzorowują ciemny
wygląd, który widoki miały już wcześniej; nie wybierają nowego motywu. Kolory palety pochodzą z `theme.css`
Tailwind 4.3.3.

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

`--destructive`, `--chart-*` i `--sidebar-*` oraz cały blok `.dark` zostały bez zmian. Klasy `.dark` nic w `src/`
nie ustawia, a jej włączenie zmieniłoby przyciski `outline`.

Klasy publikowane dodatkowo przez `@theme inline`: `link`, `link-hover`, `title-from`, `title-to`. `bg-cosmic`
buduje gradient z `--background` i `--background-mid`.

## Fokus

Pierścień i domyślny obrys to `--ring` w pełnym kryciu (`button.tsx`: `focus-visible:ring-ring`; `global.css`:
`outline-ring`). Przy 50% kryciu `purple-400` miałby 2,33:1 wobec karty `#252b3b`, w pełnym ma 5,06:1.
