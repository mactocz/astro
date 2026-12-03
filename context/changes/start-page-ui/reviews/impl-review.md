<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Start page ui Implementation Plan

- **Plan**: context/changes/start-page-ui/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-03
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Weryfikacja

Przejrzano commity `master..HEAD` (`bf1c131`..`43897f5`).

- `npm run lint`: kod 0, 2 ostrzeżenia (F5).
- `npx astro check`: 0 błędów, 0 ostrzeżeń.
- `npm test`: 2586/2586 w 30 plikach. `npm run build`: przechodzi.
- `npm run smoke` na lokalnym stacku przeciw `npm run preview`: „All smoke steps passed”.
- `scripts/start-page-shots.mjs`: przechodzi; pierścień fokusu `Button` na `/auth/signin` bez przezroczystości.
- Skan literałów na `AppHeader.astro`, `Welcome.astro`, `index.astro`: 0 linii. W `src/` brak odwołań do `Topbar`.
- Punkty ręczne: obejrzane zrzuty (nagłówek planisty przed i po różni się tylko e-mailem konta) i kroki smoke testu
  dla przekierowań zgadzają się z odhaczeniami.
- Nie powtórzono: próby z literałem dopisanym do widoku (4.1; wykrywanie pokrywają testy wzorca) ani stanu
  `anon-config-error` (wymaga budowania bez `.dev.vars`).

Po triage (werdykty i liczby ustaleń wyżej opisują stan sprzed poprawek): `npm run lint` bez błędów i ostrzeżeń,
`npx astro check` czysty, `npm test` 2605/2605, `npm run build` i `npm run smoke` przechodzą, anonimowe zrzuty są
identyczne z zapisanymi, a w `forced-colors` przyciski mają obrys 2 px.

Drobne różnice względem planu, bez ustalenia: skrypt zrzutów wypisuje końcowy URL tylko dla zrzutów całych stron
`/` i `/planner`, a poza tabelą planu robi `norole-home-focus-N` i `norole-home-hover-N` (opisane w `visual-gate.md`).

## Findings

### F1 — „Zaloguj się” na `/` nie ma fokusu w wysokim kontraście

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/ui/button.tsx:8, src/components/Welcome.astro:47
- **Detail**: `buttonVariants` ma `outline-none`, czyli bezwarunkowe `outline-style: none`, a pierścień fokusu to
  `box-shadow`, który tryb `forced-colors` usuwa. Potwierdzone w Edge z emulacją `forced-colors`: link w nagłówku ma
  `outline: solid 2px`, główny przycisk `outline: none` i `box-shadow: none`. Ktoś, kto przechodzi Tabem, nie widzi,
  gdzie jest fokus. Na `master` był tu zwykły link z domyślnym obrysem przeglądarki, więc na `/` to regresja. Plan
  wymagał trybu wysokiego kontrastu tylko dla nagłówka, a `visual-gate.md` o przycisku nie mówi. Pozostałe `Button`
  miały ten brak już wcześniej.
- **Fix**: W bazowych klasach `buttonVariants` zamienić `outline-none` na `focus-visible:outline-hidden` (jak w
  `AppHeader.astro:14`).
  - Strength: Naprawia `/` i każdy `Button`; poza `forced-colors` wygląd się nie zmienia.
  - Tradeoff: Zmiana wspólnego komponentu, poza kontraktem fazy 1.
  - Confidence: HIGH — Tailwind 4.3.3 dodaje przy `outline-hidden` obrys w `@media (forced-colors: active)`.
  - Blind spot: Poprawki nie sprawdzono jeszcze w przeglądarce.
- **Decision**: FIXED + ACCEPTED-AS-RULE: Fokus widoczny także w forced-colors. Po poprawce w Edge z `forced-colors`
  przycisk na `/` i „Sign in” mają `outline: solid 2px`; anonimowe zrzuty w zwykłym trybie są identyczne z zapisanymi.

### F2 — README i komentarze smoke testu opisują stare `/`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: README.md:240, scripts/smoke.mjs:64-65, scripts/smoke.mjs:398
- **Detail**: README mówi, że przy otwarciu `/` z sesją „the planner and an account without a role go where they did
  before”. Planista jest teraz przekierowany na `/planner`. Komentarz w smoke teście powtarza to samo („everyone else
  goes where they did before”), a opisy smoke testu w README (264, 284) nie wspominają o wariantach strony startowej.
  Plan wymieniał tylko `CLAUDE.md`, który jest zaktualizowany.
- **Fix**: Poprawić zdanie w README.md:240 i oba komentarze w `scripts/smoke.mjs`, a w opisie smoke testu w README
  dopisać warianty `/`.
- **Decision**: FIXED

### F3 — Strażnik literałów przepuszcza to, czego zakazuje reguła

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/ui-guard.test.ts:8-9
- **Detail**: `CLAUDE.md` mówi „no literal colour … and no arbitrary value”, a test przepuszcza (sprawdzone na jego
  regexie): `border-t-white`, `decoration-purple-300`, `accent-purple-500`, `placeholder-white/40`,
  `ring-offset-white`, `w-[50%]`, `h-[80vh]`, `max-w-[60ch]`, `grid-cols-[1fr_2fr]`, `bg-[red]`, `[color:red]`,
  `style="color: white"`. W drugą stronę `href="#feed"` jest łapane jako kolor. Regex jest zgodny z planem, więc to
  luka planu. Dzisiejsze trzy widoki są czyste.
- **Fix A ⭐ Recommended**: Poszerzyć wzorzec: dowolna wartość arbitralna (bez wariantów typu `data-[…]:`), dowolna
  właściwość arbitralna i brakujące prefiksy, z przykładami w `it.each`.
  - Strength: Test pilnuje tego, co mówi reguła, a kolejne widoki dopisane do listy są od razu chronione.
  - Tradeoff: Dłuższy regex i ryzyko fałszywych alarmów; kolory w `style` nadal poza zasięgiem.
  - Confidence: HIGH — wiadomo dokładnie, które przypadki przechodzą, a test ma już tabelę przykładów.
  - Blind spot: Nie sprawdzono na widokach, które dołączą do listy później.
- **Fix B**: Zostawić test i dopisać w `CLAUDE.md`, że łapie tylko część reguły (klasy palety z typowymi prefiksami,
  hex, funkcje kolorów, wartości w px i rem).
  - Strength: Jedno zdanie, bez ryzyka fałszywych alarmów.
  - Tradeoff: Reszta reguły zależy od tego, czy agent o niej pamięta.
  - Confidence: HIGH — nie zmienia kodu.
  - Blind spot: None significant.
- **Decision**: FIXED via Fix A (także palety `mauve`, `olive`, `mist`, `taupe` i `oklab()`, `lab()`, `lch()`, `hwb()`;
  nazwane kolory w `style` nadal poza zasięgiem). `ui-guard.test.ts`: 36/36.

### F4 — Skrypt zrzutów może zostawić konta po przerwaniu

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/start-page-shots.mjs:91-99, 159-188, 413-429
- **Detail**: Konta (w tym z rolą `planner`) nie są usuwane, gdy: przeglądarka padnie lub zerwie WebSocket (brak
  `onclose`, wywołanie `send` nigdy się nie kończy i `finally` się nie wykonuje; próba subagenta: Node kończy z kodem
  13), ktoś wciśnie Ctrl+C (brak obsługi sygnału) albo pierwszy `DELETE` rzuci błąd (pętla w `removeAccounts` się
  urywa). Szkoda jest mała: tylko lokalny stack, a losowe hasło nie jest wypisywane.
- **Fix**: `try/catch` na każde konto w `removeAccounts`, odrzucanie oczekujących wywołań w `socket.onclose` i obsługa
  `SIGINT` wywołująca sprzątanie.
- **Decision**: FIXED. Na lokalnym stacku po zwykłym przebiegu, po zabiciu Edge i po `SIGINT` wyemitowanym w procesie
  (nie prawdziwym Ctrl+C) zostało 0 kont `shots-*`.

### F5 — Dwa nowe ostrzeżenia lint

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/components/AppHeader.astro:27, src/components/Welcome.astro:47
- **Detail**: `astro/prefer-class-list-directive` w obu nowych miejscach. To jedyne ostrzeżenia lint w repozytorium.
- **Fix**: `class:list={[linkClass]}` i `class:list={[buttonVariants({ size: "lg" })]}`.
- **Decision**: FIXED. `npm run lint` bez ostrzeżeń.

### F6 — `/dashboard` z `lang="en"` ma polskie teksty

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/dashboard.astro:8-12, 28, 35
- **Detail**: Plan uznał `/dashboard` za stronę angielską, a ma polskie „planista”, „pracownik”, „brak roli”, „Panel
  planisty” i „Mój grafik”. Czytnik ekranu przeczyta je z angielską wymową.
- **Fix**: Dodać `lang="pl"` na elementach z polskim tekstem.
- **Decision**: FIXED
