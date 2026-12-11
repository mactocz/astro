<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Spójność siatki obsadzania z bazą

- **Plan**: context/changes/testing-grid-consistency/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-11
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

Drobne dodatki ponad plan (`NO_PROXY` w `playwright.config.ts`, wspólny strażnik hosta w `scripts/local-supabase.mjs`, `key` na ponownym pytaniu o usunięcie) służą zaplanowanym punktom. Odchylenia zapisane w `change.md` zgadzają się z kodem. Lista „What We're NOT Doing” nie jest naruszona.

## Evidence (success criteria, run on HEAD 33023a7)

- `npm run lint`: bez błędów; `npx astro check`: 0/0/0; `npm test`: 33 pliki, 2723 testy.
- `npm run test:e2e` na lokalnym stacku: 11/11 (logowanie, 9 scenariuszy, sprzątanie). Z `SUPABASE_URL=https://example.supabase.co` kod 1 przed buildem, `dist/server` bez zmian.
- `npm run smoke` na `npm run preview` z lokalną bazą: „All smoke steps passed”.
- `npx supabase migration up --local`: nic do zastosowania; build przeszedł w ramach e2e.
- `npx prettier --check context/foundation/test-plan.md`: ok. `CLAUDE.md` wymienia `confirmRemoval` i `p_confirm_removals` tylko jako usunięte.
- 3.6 powtórzone dwiema sesjami `psql`: w trakcie zapisu grafiku odczyt przechodzi, a `insert` do `schedule_assignments` kończy się na `lock_timeout`; po rollbacku ten sam `insert` dochodzi do klucza obcego. Brak zakleszczenia z `approve_schedule` sprawdzony tylko przez porównanie kolejności blokad.
- 1.6: po przebiegu 0 wierszy i kont `E2E-` / `e2e-`.
- 1.5, 2.1 (czerwone przed zmianą), 2.6, 2.7 i 3.5 nie były powtarzane; opierają się na odhaczeniu w Progress.

## Evidence after the triage fixes (2026-12-11, uncommitted on top of 33023a7)

- `npm run lint`: bez błędów; `npx astro check`: 0/0/0; `npm test`: 33 pliki, 2727 testów.
- `npm run test:e2e`: 12/12 (10 scenariuszy). `npm run smoke` na preview: „All smoke steps passed”.
- Prettier: w `CLAUDE.md` zmieniłby tylko tabele z wierszy 145–152, jak przed poprawkami; pozostałe zmienione pliki są sformatowane.

## Findings

### F1 — Siatka zablokowana bez słowa, gdy trwa sprawdzanie

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useAssignments.ts:111, src/components/schedules/AssignmentGrid.tsx:212-218
- **Detail**: Po niepewnym wyniku stan `checking` blokuje siatkę (`aria-disabled`, kliknięcia ignorowane) i ukrywa wszystkie niepewne komunikaty, także pokazane wcześniej, razem z przyciskiem „Odśwież stronę”. Nie ma tekstu o sprawdzaniu ani stylu dla `aria-disabled`. `settle()` rusza dopiero bez kliknięć w locie, a `fetch` w `toggle` nie ma limitu czasu: jeśli kliknięcie A dostanie 500, a B wisi, strona stoi tak, dopóki przeglądarka sama nie zerwie B (może to trwać minuty). Przy samym sprawdzeniu cisza trwa do 10 s. Plan kazał blokować siatkę, ale nie przewidział limitu czasu dla zapisu ani komunikatu.
- **Fix A ⭐ Recommended**: Limit czasu na `fetch` w `toggle` i `approve` (`AbortSignal.timeout`, dłuższy niż sprawdzenie, np. 30 s; przerwanie trafia do `catch`, czyli liczy się jako niepewne), tekst „Sprawdzam, czy zapis się udał…” (`role="status"`) w czasie `checking` i widoczny styl `aria-disabled:` na przyciskach zmian.
  - Strength: Usuwa i nieograniczoną blokadę, i ciszę; limit czasu jak w `useReconcile.ts:39`, styl jak w `VersionActions.tsx`.
  - Tradeoff: Przerwane żądanie może jeszcze dojść na serwerze (F4); smoke porównuje HTML tej strony, więc komunikat dodawać tylko w czasie sprawdzania i uruchomić smoke.
  - Confidence: HIGH — ścieżka przeczytana w kodzie.
  - Blind spot: Nie odtworzone w przeglądarce.
- **Fix B**: Sam limit czasu na `fetch`.
  - Strength: Kilka linii, zamyka nieograniczoną blokadę.
  - Tradeoff: Zostaje cisza przez czas limitu i do 10 s sprawdzenia.
  - Confidence: HIGH — jak wyżej.
  - Blind spot: Nie odtworzone w przeglądarce.
- **Decision**: FIXED via Fix A, bez wolnego testu e2e (limit 30 s nie ma testu w zestawie)

### F2 — „Usuń wygenerowane” zostawia komunikat, który prowadzi do przywrócenia wpisu

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useAssignments.ts:151-153
- **Detail**: Gdy zdjęcie wygenerowanego wpisu zostanie odrzucone, wpis wraca, a komunikat „…: Nie udało się zapisać przypisania. Spróbuj ponownie.” zostaje. „Usuń wygenerowane” usuwa potem ten wpis, ale nie czyści błędów; kliknięcie „ponownie” dodaje przypisanie z powrotem, już jako ręczne. To otwarta pozycja z `change.md` (po fazie 2), bez decyzji; nie ma jej w §7 planu testów ani w `CLAUDE.md`.
- **Fix**: W `removeGenerated()` dodać `setErrors((prev) => withoutClickErrors(prev, [...generatedKeys]))` i scenariusz e2e (odrzucony `DELETE` wygenerowanego wpisu, „Usuń wygenerowane”, brak komunikatu).
- **Decision**: FIXED (Fix now); scenariusz w `e2e/refused-click.spec.ts` był czerwony przed poprawką i zielony po niej

### F3 — Powód odmowy przy powtórce niepewnego wpisu ginie

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/save-outcome.ts:45-47
- **Detail**: Gdy wpis jest niepewny, a powtórka dostaje odmowę, `withClickError` zwraca tę samą listę. Planista robi to, o co prosi komunikat („kliknij ten wpis ponownie”), wpis mignie i nic się nie zmienia; przy wygasłej sesji nigdy nie zobaczy „Sesja wygasła…”.
- **Fix**: Zostawić `uncertain: true`, ale pokazać też powód ostatniej próby („… Ostatnia próba: <powód>”) i poprawić test „keeps an uncertain result when a later try is refused”.
- **Decision**: FIXED (Fix now); `ClickError.refusal` i `formatClickError` w `save-outcome.ts`, z testami jednostkowymi

### F4 — Sprawdzenie strony może wyprzedzić zapis, który jeszcze trwa

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useReconcile.ts:33-46
- **Detail**: Nie odtworzone, wynika z kodu. Przy zerwanym połączeniu albo 504, gdy `POST` czeka na blokadę z `save_schedule` lub `approve_schedule`, odczyt strony przechodzi (odczyty nie czekają), strona ładuje się ze stanem sprzed zapisu, a zapis wchodzi chwilę później. Zatwierdzenie i generowanie z takiego widoku i tak zostaną odrzucone. `CLAUDE.md` obiecuje, że po przeładowaniu strona pokazuje to, co ma baza.
- **Fix**: Jeśli autor przyjmuje tę lukę, dopisać ją do §7 planu testów i osłabić zdanie w `CLAUDE.md`.
- **Decision**: ACCEPTED (autor przyjął lukę 2026-12-11); dopisana do §7 planu testów i do `CLAUDE.md`

### F5 — `npm run test:e2e` nie ma w README ani w AGENTS.md

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: README.md:52-58, AGENTS.md:31-39
- **Detail**: `CLAUDE.md` i plan testów opisują polecenie, a lista poleceń w README i `AGENTS.md` nie. Wcześniejsze zmiany aktualizowały `AGENTS.md` w fazie dokumentacji.
- **Fix**: Po jednej linii w obu: tylko lokalny stack, uruchamiać po zmianie strony obsadzania.
- **Decision**: FIXED (Fix now)

### F6 — E2e loguje planistę w każdym teście

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: e2e/support/database.ts:72-78
- **Detail**: Ryzyko niestabilności, nie wystąpiło. Około 10 logowań na przebieg przy limicie 30 na 5 minut (`supabase/config.toml:205`), więc kilka przebiegów pod rząd albo razem ze smoke może dać 429 w przypadkowym teście.
- **Fix**: Trzymać zalogowanego klienta w zmiennej modułu (przebieg ma jednego workera).
- **Decision**: FIXED (Fix now); `plannerClient()` w `e2e/support/database.ts`
