---
change_id: start-page-ui
title: Start page ui
status: archived
created: 2026-12-03
updated: 2026-12-04
archived_at: 2026-12-04T07:05:13Z
---

## Notes

Zmiana wizualna prowadzona przez `/10x-ui`: audyt i poprawa jednego widoku.

- **Widok:** `/` (`src/pages/index.astro`, `src/components/Welcome.astro`, `src/components/Topbar.astro`).
- **Źródło tokenów:** `src/styles/global.css` (`:root`, `@theme inline`). **Komponenty:** `src/components/ui`.
- **Wariant kontraktu:** tokeny istnieją, ale widok ich nie czyta. Mają jasne, neutralne wartości, a aplikacja jest
  ciemna, więc najpierw obecny wygląd trafia do tokenów; nie wybieramy nowego motywu.

### Pytanie badawcze

Audyt UI widoku `/` w dwóch kierunkach (źródło → widoki, widok → źródło). Wynik: 3–5 zarzutów pod `## Charges`
w `research.md`, każdy z plik:linia i jednym zdaniem o wpływie na użytkownika.

### Kandydaci z audytu wstępnego (2026-12-03, do weryfikacji)

1. Planista po zalogowaniu ląduje na stronie startera z przyciskiem „Sign In”: `src/pages/api/auth/signin.ts:22`,
   `Welcome.astro:28-35`. Do panelu prowadzą „Dashboard” (`Topbar.astro:10`) i „Panel planisty”
   (`src/pages/dashboard.astro:25-31`).
2. Angielska treść startera, nic o Shiftly: `Welcome.astro:23-26,39-106`, `src/layouts/Layout.astro:10`.
   `lang="en"` (`Layout.astro:14`) obejmuje też polskie widoki.
3. Literały zamiast tokenów: `Welcome.astro:22-31`, `Topbar.astro:5-24`, `global.css:113-115`; wartości w
   `global.css:6-39` nic na tym widoku nie czyta. `bg-purple-600` powtarza się w co najmniej 10 plikach.
4. „Sign In” to ręcznie stylowany link bez własnego `focus-visible` (`Welcome.astro:29-34`); `Topbar.astro:5-30`
   dubluje nagłówek z `src/layouts/PlannerLayout.astro:18-32`, po angielsku.

Skan wartości zakodowanych na sztywno przed zmianą (linie z trafieniami): `Welcome.astro` 19, `Topbar.astro` 6;
0 klas tokenów i 0 importów z `components/ui` w widoku.

### Do sprawdzenia

- Jak zmiana wartości w `global.css` wpłynie na `Button` w innych widokach (15 plików importuje z `components/ui`).
- Czy fokus klawiatury jest widoczny na ciemnym tle (nie testowane).
- Co `scripts/smoke.mjs` i `src/lib/services/access.test.ts` zakładają o `/`, jeśli planista będzie przekierowany do
  `/planner` (`smoke.mjs:11284` oczekuje dziś 200).

### Otwarte (decyzja na etapie planu)

- Czy zalogowany planista ma być przekierowywany z `/` do `/planner`, jak pracownik do `/my-schedule`
  (`src/middleware.ts:29`)? Rekomendacja z audytu wstępnego: tak.
- Angielska strona logowania to osobny widok, poza tą zmianą.
