# Tokeny

Role błędu, powodzenia i ostrzeżenia, których potrzebują strony logowania i pola formularzy. Wartości są w `:root` w
`src/styles/global.css`, publikowane jako klasy przez `@theme inline`. Kolory pochodzą z `theme.css` Tailwind 4.3.3.
Pozostałe tokeny: `context/changes/start-page-ui/tokens.md`.

| Token                          | Wartość                           | Skąd                                |
| ------------------------------ | --------------------------------- | ----------------------------------- |
| `--destructive` (zmiana)       | `oklch(70.4% 0.191 22.216)`       | `red-400`                           |
| `--destructive-surface` (nowy) | `oklch(39.6% 0.141 25.723 / 30%)` | dzisiejsze tło błędu, `red-900` 30% |
| `--success` (nowy)             | `oklch(87.1% 0.15 154.449)`       | `green-300`                         |
| `--warning` (nowy)             | `oklch(87.9% 0.169 91.605)`       | `amber-300`                         |
| `--warning-foreground` (nowy)  | `oklch(96.2% 0.059 95.617)`       | `amber-100`                         |

Klasy: `destructive`, `destructive-surface`, `success`, `warning`, `warning-foreground`. Blok `.dark` bez zmian.

## Kontrast tekstu błędu

`red-400` na karcie formularza (biel 10% na `#0f1529`): 4,77:1; w ramce z `--destructive-surface`: 4,65:1 (wyliczone).
W ramce podbarwionej samym `destructive` od 10% krycia tekst spada poniżej 4,5:1, więc tłem błędu jest
`--destructive-surface`.

Wariant `destructive` przycisku miałby przy tej wartości biały tekst 2,89:1. W `src/` nie ma
`variant="destructive"`; przed pierwszym użyciem trzeba dobrać mu kolor tekstu.
