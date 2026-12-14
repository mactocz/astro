# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-14

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "the
   team is worried about X, and the failure would surface somewhere in
   area Y" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents _what
   could fail_ and _why we believe it's likely_ — drawn from documents,
   interview, and codebase _signal_ (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `src/`, `supabase/`.

Wywiad został przerwany po trzech pominiętych pytaniach, więc mapa ryzyk opiera się na dokumentach, przeglądach i historii git, bez obaw autora (zasada 2 nie miała danych wejściowych).

## 2. Risk Map

| #   | Risk (failure scenario)                                                                                                                              | Impact | Likelihood | Source (evidence — not anchor)                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Siatka pokazuje co innego niż baza: po odrzuconym, zerwanym lub równoległym zapisie planista zatwierdza coś, czego nie widzi, albo traci ręczny wpis | High   | High       | przegląd schedule-approval (F1) i schedule-generation (F1, F3); PRD Guardrails, FR-011; hot-spot `src/components/hooks/` (27 commitów/30 dni, 0 testów)  |
| 2   | Naruszenie reguł czasu pracy nie jest pokazane albo ma złą wagę i grafik daje się zatwierdzić                                                        | High   | Medium     | PRD Guardrails, US-01, Open Question 1; roadmapa S-05 (ryzyko błędnej interpretacji progu); hot-spot `src/lib/services/` (44 commity/30 dni)             |
| 3   | Odczyt z bazy zawodzi lub jest obcięty, a aplikacja mówi „nic nie ma” zamiast „nie sprawdzono”                                                       | High   | Medium     | `CLAUDE.md` (opis smoke testu: stany obcięcia i błędu częściowo nieobjęte); PRD Guardrails; hot-spot `src/lib/` (29 commitów/30 dni)                     |
| 4   | Pracownik lub konto bez roli czyta albo zmienia cudze dane (zmiany, nieobecności, szkice, statusy wniosków), także wprost przez API bazy             | High   | Medium     | PRD NFR (pracownik widzi tylko własne dane), Access Control; przegląd employee-absence-report (F2); hot-spot `supabase/migrations/` (12 commitów/30 dni) |
| 5   | Wdrożony kod nie pasuje do bazy lub ustawień na produkcji: strony padają albo pracownik dostaje informację, że nie ma go w grafiku                   | High   | Medium     | `infrastructure.md` (rejestr ryzyk: rollback a schemat); przegląd employee-invitation (F1), schedule-new-version (F1); CI bez kroku wdrożenia            |

Poza mapą:

- **Limit 10 ms CPU na planie Workers Free** należy do obserwowalności (`wrangler tail`), nie do testów: test lokalny go nie zmierzy.
- **Zaproszenia i reset hasła** są objęte testami jednostkowymi i smoke, więc nie dostają osobnego etapu.
- **Noc zmiany czasu (pytanie produktowe, nierozstrzygnięte).** Reguły liczą minuty bez strefy czasowej, a `work-time-rules.md` o zmianie czasu nie mówi: w marcu przerwa liczona jako 11 h trwa 10 h, a w październiku zmiana 22:00–06:00 ma 9 h. Dopóki autor tego nie rozstrzygnie, nie ma zachowania do przetestowania.

### Risk Response Guidance

| Risk | What would prove protection                                                                                                                                               | Must challenge                                                                           | Context `/10x-research` must ground                                                          | Likely cheapest layer                                                                | Anti-pattern to avoid                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| #1   | Po odrzuconym, zerwanym i równoległym zapisie ekran nie udaje, że coś zapisano; zatwierdzenie niewidzianego stanu jest odrzucane; ręczny wpis nie znika bez potwierdzenia | „Cofnięcie zmiany po błędzie wyrównuje ekran z bazą” (odpowiedź mogła zginąć po zapisie) | Jak siatka uzgadnia stan, które akcje blokują inne, które odpowiedzi wymuszają przeładowanie | e2e z przerywanymi żądaniami (kilka przepływów); unit, gdzie logikę da się wydzielić | Sam happy path; asercja na ekranie bez sprawdzenia bazy                 |
| #2   | Przypadki z `work-time-rules.md` i US-01 (progi, północ, święta, krawędzie nieobecności) dają właściwe wskazanie i wagę, a krytyczne blokuje zatwierdzenie                | „Setki zielonych testów oznaczają poprawne reguły” (powstawały razem z kodem)            | Które przypadki z dokumentu nie mają testu i skąd biorą się wartości oczekiwane              | unit                                                                                 | Wartości oczekiwane przepisane z wyniku kodu; snapshot listy wskazań    |
| #3   | Gdy odczyt zasilający werdykt zawiedzie lub jest niepełny, użytkownik widzi „nie sprawdzono” albo błąd, a nieodwracalna akcja jest zablokowana                            | „Pusta lista oznacza brak kolizji i naruszeń”                                            | Każdy odczyt zasilający werdykt i to, jak zgłasza błąd oraz obcięcie                         | integracja z wstrzykniętym błędem lub obciętą odpowiedzią                            | Sprawdzanie tylko strony błędu; test, który sprawdza własny mock        |
| #4   | Każda rola (anonim, bez roli, pracownik, planista) dostaje dokładnie to, co powinna, a nowy obiekt lub trasa bez zadeklarowanego oczekiwania wywraca test                 | „Smoke pokrywa RLS” (pokrywa to, o czym ktoś pamiętał); „403 w aplikacji chroni dane”    | Co jest osiągalne z tokenem pracownika, co omija RLS, gdzie dziś są zapisane oczekiwania     | integracja z lokalnym Supabase                                                       | Powielanie tego, co smoke już sprawdza; asercja na samej klasie statusu |
| #5   | Brakująca migracja zatrzymuje wydanie, zanim zobaczą je użytkownicy                                                                                                       | „Zielone CI to działająca produkcja” (CI ma świeżą bazę ze wszystkimi migracjami)        | Przebieg wdrożenia i ustawienia hostowanego projektu, od których zależy aplikacja            | bramka tylko do odczytu przed wdrożeniem i lista ręcznych sprawdzeń po nim           | Smoke test uruchamiany na produkcji; lokalna konfiguracja jako dowód    |

## 3. Phased Rollout

| #   | Phase name                    | Goal (one line)                                                                      | Risks covered     | Test types              | Status        | Change folder             |
| --- | ----------------------------- | ------------------------------------------------------------------------------------ | ----------------- | ----------------------- | ------------- | ------------------------- |
| 1   | Spójność siatki z bazą        | Dowieść, że planista nie zatwierdza ani nie traci tego, czego nie widzi na ekranie   | #1                | e2e (Playwright) + unit | complete      | testing-grid-consistency  |
| 2   | Naruszenie nie znika po cichu | Dowieść, że reguły zgadzają się z dokumentem, a brak danych nie udaje braku naruszeń | #2, #3            | unit + integration      | complete      | testing-silent-violations |
| 3   | Kompletna macierz dostępu     | Dowieść, że nowy obiekt bez zadeklarowanego dostępu dla każdej roli nie przechodzi   | #4                | integration             | change opened | testing-access-matrix     |
| 4   | Bramki jakości                | Utrwalić poziom w CI, przy commicie i przed wdrożeniem                               | #5, cross-cutting | gates                   | not started   | —                         |

## 4. Stack

Baza testów: `meaningful`. Przy otwarciu planu Vitest miał 32 pliki (co najmniej 765 przypadków), wszystkie w `src/lib/`, a etap 1 dodał do nich `save-outcome.test.ts` i przypadki `classifySaveFailure`; smoke test sprawdza HTTP, HTML i RLS. Wyspy i hooki React nie mają testów jednostkowych; siatkę obsadzania sprawdza od etapu 1 e2e (§6.3).

| Layer            | Tool                                           | Version        | Notes                                                                                                  |
| ---------------- | ---------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------ |
| unit             | Vitest w workerd (`@cloudflare/vitest-plugin`) | 5.0.5, 1.4.4   | testy obok kodu, nigdy w `src/pages/`                                                                  |
| integration      | własny smoke test na lokalnym Supabase         | n/a            | `npm run smoke`; nigdy na produkcji                                                                    |
| integration      | Vitest z atrapą `fetch` pod `supabase-js`      | 5.0.5, 1.4.4   | trasy API i moduły odczytów bez bazy, w `npm test` i CI; przepis w §6.2                                |
| API / DB failure | `scripts/failing-supabase-proxy.mjs`           | n/a            | zastępczy serwer bazy, dziś używany ręcznie                                                            |
| e2e              | `@playwright/test`, tylko Chromium             | 1.65.2         | `npm run test:e2e` na lokalnym Supabase, nigdy na hostowanej bazie; poza CI do etapu 4; przepis w §6.3 |
| accessibility    | none                                           | —              | żaden etap tego planu jej nie dodaje                                                                   |
| visual (ręczny)  | `scripts/start-page-shots.mjs`                 | n/a            | zrzuty do oceny człowieka, poza CI                                                                     |
| static           | ESLint, `astro check`, TypeScript              | 10.10.0, 6.0.3 | Astro 7.3.2, React 19.3.0, Supabase CLI 2.117.0                                                        |

**Stack grounding tools (current session):**

- Docs: none — brak Context7 i MCP dokumentacji; checked: 2026-12-07
- Search: WebSearch — przewodnik testów Astro pokazuje e2e na `npm run preview` (przeczytane tylko fragmenty, potwierdzić w badaniu etapu 1); wersja Playwright potwierdzona w rejestrze npm; checked: 2026-12-07
- Runtime/browser: brak Playwright MCP; automatyzacja Chrome dostępna jako skill, nieużyta; checked: 2026-12-07
- Provider/platform: brak MCP Supabase, Cloudflare i GitHub; Linear MCP niezalogowany, bez znaczenia dla bramek; checked: 2026-12-07

## 5. Quality Gates

| Gate                             | Where                  | Required?                    | Catches                                      |
| -------------------------------- | ---------------------- | ---------------------------- | -------------------------------------------- |
| lint + `astro check` + build     | CI (push i PR)         | required (działa)            | błędy typów, lint i budowania                |
| unit                             | local + CI             | required (działa)            | regresje logiki                              |
| smoke na lokalnym Supabase       | CI (push i PR)         | required (działa)            | regresje tras, stron i polityk               |
| e2e siatki obsadzania            | local, od etapu 4 w CI | required after §3 Phase 4    | rozjazd ekranu z bazą                        |
| kompletność macierzy dostępu     | local + CI             | required after §3 Phase 3    | nowy obiekt bez ochrony                      |
| pre-commit (lint-staged)         | local                  | planned — §3 Phase 4         | dziś nie działa: hook nie jest zainstalowany |
| bramka migracji przed wdrożeniem | local                  | required after §3 Phase 4    | kod wdrożony przed migracją                  |
| ręczne sprawdzenie po wdrożeniu  | produkcja              | recommended after §3 Phase 4 | różnice ustawień hostowanego projektu        |

## 6. Cookbook Patterns

Do czasu uzupełnienia obowiązują konwencje z `CLAUDE.md` (sekcja Commands).

### 6.1 Adding a unit test

- **Gdzie**: obok kodu, który sprawdza (`src/lib/services/rules.test.ts` przy `rules.ts`), nigdy w `src/pages/` (Astro zrobiłby z pliku trasę). Reguła biznesowa to czysta funkcja w `src/lib/services/`, bez importów `astro:*` (w testach się nie rozwiązują) i `cloudflare:workers`. Jeden plik uruchamia `npm test -- src/lib/services/rules.test.ts`.
- **Skąd wartość oczekiwana**: z dokumentu (`context/foundation/prd.md`, np. US-01; `context/foundation/work-time-rules.md`, artykuły i decyzje D1–D8) albo z zapisanej decyzji (`CLAUDE.md`, np. „Decisions of the rules”), nigdy z wyniku kodu. Kod w kilku miejscach świadomie odbiega od dokumentu (przekroczenie normy tygodniowej to ostrzeżenie, nie wskazanie krytyczne), więc najpierw sprawdź, czy jest taka decyzja; tabelę tych różnic ma badanie zmiany `testing-silent-violations`. Nazwa testu wskazuje źródło (`D7: ...`, `art. 128 § 3: ...`). Test czerwony na obecnym kodzie to rozbieżność dla autora: bez jego decyzji nie zmienia się ani kodu, ani oczekiwanej wartości.
- **Para na granicy**: każdy próg z obu stron, na granicy i minutę za nią (D7: praca równa normie bez ostrzeżenia, minuta więcej z ostrzeżeniem). Przypadek ma odróżniać `<` od `<=`: dwie zmiany 12 h od 08:00 w kolejne dni (druga zaczyna się dokładnie 24 h po pierwszej) przypinają koniec doby, a odstęp trzech dni go nie przypina.
- **Asercja**: dokładny zbiór wskazań (`toStrictEqual` na `[rule, actual, limit]` albo `[key, actual, limit]`), nie snapshot i nie „zawiera”. Niezależność od kolejności wejścia sprawdza `expectDeterministic` z `src/lib/testing/determinism.ts`. Czy test naprawdę pilnuje wiersza kodu, pokazuje próba czerwieni (§6.2).

### 6.2 Adding an integration test

- **Gdzie**: trasa, która na podstawie odczytów zapisuje, w `src/lib/route-tests/<trasa>.test.ts`; moduł odczytów obok kodu, w `src/lib/<moduł>.test.ts`. Wzorce do skopiowania: `src/lib/route-tests/approve.test.ts` i `src/lib/approvals.test.ts`. Sprawdzana zasada: nieudany lub obcięty odczyt daje błąd albo „nie sprawdzono”, nigdy pusty wynik.
- **Atrapa**: `fakeSupabase({ tables, functions, writes, faults })` z `src/lib/testing/fake-supabase.ts` daje prawdziwego klienta `supabase-js` z podstawionym `fetch`, więc `error` i `count` czyta biblioteka. Wywołuje się ją w środku testu. Wiersze mają nazwy kolumn bazy; filtry, kolejność i limit zapytania są ignorowane (podajesz to, co ma być odpowiedzią), a żądanie bez przygotowanej odpowiedzi wywraca test. `sentWrites()` to wszystko poza GET i HEAD (także RPC), `callsOf(requests)` pokazuje, co poszło. Gdy ważne jest, o które wiersze prosi kod (okno dat, `source`, osoba z sesji), sprawdź parametry przez `queryOf(metoda, tabela)`. Nowy test trasy albo błędu i obcięcia pisz na `fakeSupabase`; starsze `absences.test.ts` i `vacation-impact.test.ts` mają własnego klienta, który zapisuje cały łańcuch zapytania.
- **Trasa i dane**: handler z `@/pages/api/...` wywołany jako `POST({ request, locals: { supabase }, params } as unknown as APIContext)`; do `locals` dochodzą `user` i `role`, gdy trasa je czyta (`my-absences.test.ts`). Dla tras działających na szkicu wiersze i to, co wysyła strona (`basis` z prawdziwego `approvalBasis` i przypisania), buduje `buildRouteFixture(scenariusz)` z `src/lib/testing/route-fixtures.ts` (tydzień od 02.11.2026, bez święta). Trasy, które w czasie działania sięgają po `astro:*` (logowanie, wylogowanie, zaproszenie), w Vitest się nie załadują.
- **Kontrola pozytywna**: te same dane bez usterki kończą się zapisem. Bez niej „nic nie zapisano” może być prawdą z innego powodu.
- **Trzy usterki** (`faults: { <tabela>: ... }`): `error` (baza odpowiada 500), `cut` (licznik mówi o wiersz więcej, niż przyszło; podane wiersze są w komplecie, więc tylko licznik stoi na drodze) i `no_count` (`*` zamiast licznika, jak pisze PostgREST, gdy nie liczył). Test trasy sprawdza przy każdej: odpowiedź błędu, puste `sentWrites()`, że ten odczyt poszedł (`callsOf(requests)` zawiera `GET /rest/v1/<tabela>`) i przyczynę w logu (`failedRead(scope, fault)` z `route-fixtures.ts`). Test modułu oczekuje wyjątku zamiast `null` czy `[]` i ma obok kontrolę pozytywną na zdrowym odczycie. Odczyt, który nie prosi o licznik (`schedules`), dostaje tylko `error`. Macierz dla szkicu jest gotowa: `BROKEN_DRAFT_READS`.
- **500, nie 503**: po 503, 520 i błędzie sieci `postgrest-js` ponawia GET i HEAD z rosnącą przerwą i test przekracza limit czasu. Własne 503 trasy (`rules_unavailable`) to jej odpowiedź i można je sprawdzać.
- **Nowa reguła**: scenariusze zatwierdzania w `approve.test.ts` to `Record<ViolationRule, …>`, więc reguła bez scenariusza nie przejdzie `npx astro check` (`npm test` typów nie sprawdza).
- **Próba czerwieni**: gdy test jest zielony, zepsuj w kodzie produktu wiersz, którego pilnuje (np. usuń `absences` z `safeEvaluate` w trasie zatwierdzania), uruchom ten jeden plik i przywróć `git checkout -- <plik>`. Przedtem dodaj własną pracę do indeksu (`git add`) i upewnij się, że ten plik nie ma zmian poza indeksem (`git diff -- <plik>` nic nie wypisuje), bo `checkout` je skasuje. Wiersz zmieniaj w źródle, nie pluginem `transform` Vite: zmutowany moduł zostaje w `node_modules/.vitest-cache` i psuje następne przebiegi.
- **Czego to nie dowodzi**: zachowania prawdziwego PostgREST, hostowanego `max_rows`, `PT412`, RLS ani tego, co widzi użytkownik. Bazę i RLS sprawdza `npm run smoke`, ekran e2e (§6.3).

### 6.3 Adding an e2e test

- **Gdzie**: `e2e/<scenariusz>.spec.ts`, pomocniki w `e2e/support/` (`database.ts`: dane i odczyt bazy, `network.ts`: przerywanie żądań, `page.ts`: strona obsadzania, `run.ts`: stan przebiegu). Logowanie robi `e2e/auth.setup.ts` raz na przebieg, sprzątanie `e2e/cleanup.teardown.ts`. `npm test` (Vitest) nie podejmuje plików z `e2e/`. Wzorce do skopiowania: `e2e/uncertain-save.spec.ts` (przerwane żądania) i `e2e/second-tab.spec.ts` (druga karta).
- **Uruchomienie**: `npm run test:e2e`. Wymaga `SUPABASE_URL`, `SUPABASE_KEY` i `SUPABASE_SERVICE_ROLE_KEY` lokalnego stacku (z `npx supabase status -o env`: `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY`) i raz na maszynę `npx playwright install chromium`. Host inny niż `127.0.0.1` i `localhost` kończy przebieg przed buildem. Przebieg sam buduje aplikację i serwuje ją na porcie 4322 przeciw lokalnej bazie (szczegóły w `CLAUDE.md`, sekcja Commands); jeden worker, tylko Chromium, poza CI do etapu 4 (§5).
- **Dane**: każdy test zaczyna od `createDraft("<nazwa testu>")`: własny grafik na tydzień od 2027-03-01 (bez święta), jedna zmiana 8-godzinna, dwie osoby na pełnym etacie i obsada dwóch osób w poniedziałek, wtorek i środę, bez przypisań (generator ma co dodać, a lista wskazań ma tylko ostrzeżenia o brakach). Dane powstają tokenem planisty z przebiegu, tak jak zrobiłaby to aplikacja. Przedrostki: wiersze `E2E-<runId>-<nazwa>`, konta `e2e-<runId>@example.com` (`runId` to `Date.now()` z początku przebiegu), inne niż `Smoke-` i `smoke-`, bo smoke usuwa swoje konta po przedrostku. Sprzątanie (projekt `cleanup`) usuwa tylko te przedrostki: grafiki, potem pracowników i zmiany, potem konta. Lokalnej bazy nie resetować, bo są w niej dane autora.
- **Przerywanie żądań** (`e2e/support/network.ts`): `loseNextResponse` wykonuje zapis na serwerze (`route.fetch()`), a `fetch` strony odrzuca (`route.abort()`): „zapisane, ale odpowiedź zginęła”. `failNextResponse` daje stronie 500 po zapisie (`route.fulfill`). `cutOffCheck` sprawia, że strona obsadzania nie odpowiada na `fetch` (tak aplikacja sprawdza, czy serwer jest), a nawigacja przechodzi, bo trasa łapie tylko `resourceType() === "fetch"`; zwraca funkcję, która przywraca odpowiedź. `loseNextResponse` i `failNextResponse` zwracają `serverStatus`, więc test sprawdza, że serwer odpowiedział 200 i zapis naprawdę doszedł do bazy. Żądanie, które ma poczekać, wstrzymuje się własną trasą (`page.route` z zebranym `Route`, potem `fulfill` albo `continue`), jak w `e2e/refused-click.spec.ts`; z kilku pasujących tras pytana jest najpierw ostatnio dodana.
- **Asercja**: zawsze oba brzegi, ekran (`aria-pressed`, `aria-busy`, `aria-disabled`, `getByRole("alert")`, przyciski) i baza odczytana kluczem service-role (`readAssignments`, `readStatus`). Po zerwanej odpowiedzi ekran ma prawo różnić się od bazy do przeładowania, więc to baza rozstrzyga; sama asercja na ekranie to antywzorzec z §2. Przycisk zmiany znajduje `entryButton(page, draft, osoba, "dd.mm")` po `aria-label`, a `clickAndSave` klika i czeka na 200 zapisu.
- **Hydratacja**: serwer renderuje przyciski, zanim React przejmie wyspę, a kliknięcie przed tym nic nie robi. `waitForIslands` czeka, aż na stronie nie ma `astro-island[ssr]`; `openAssignmentPage` robi to po wejściu na stronę, a `expectReload(page, akcja)` po przeładowaniu, które strona robi sama (zdarzenie `load` jest zapisane przed akcją).

### 6.4 Adding a test for a new table, function or endpoint

- TBD — see §3 Phase 3: zadeklarowane oczekiwanie dostępu dla każdej roli.

### 6.5 Releasing a change with a migration

- TBD — see §3 Phase 4: wydanie zatrzymane, gdy bazie brakuje migracji.

### 6.6 Per-rollout-phase notes

(Uzupełniane po każdym etapie.)

- **Etap 1** (zmiana `testing-grid-consistency`, otwarta 2026-12-07): powstała infrastruktura e2e (§6.3) i dziewięć scenariuszy w trzech plikach: `second-tab.spec.ts` (zatwierdzenie i generowanie z nieaktualnej karty są odrzucane), `refused-click.spec.ts` (odrzucone kliknięcie zostaje z nazwą wpisu po cudzym sukcesie) i `uncertain-save.spec.ts` (utracona odpowiedź i 500 po zapisie kliknięcia oraz zatwierdzenia, także gdy strona jest nieosiągalna). Scenariusze `refused-click` i `uncertain-save` były najpierw czerwone z oczekiwanego powodu, potem zielone. Przegląd implementacji (2026-12-11) dodał dziesiąty, w `refused-click.spec.ts`: „Usuń wygenerowane” zdejmuje komunikat o odrzuconym wpisie, który usuwa. Etap zmienił zachowanie w trzech miejscach: wynik zapisu „zapisane / odrzucone / niepewne” z samoczynnym przeładowaniem po niepewnym (`save-outcome.ts` z testami jednostkowymi, `useReconcile`), lista błędów kliknięć zamiast jednego komunikatu i potwierdzenie usunięcia przypisań związane z odciskiem zestawu zamiast flagi (migracja `20261207120000_save_schedule_removal_token.sql`, `npx supabase db push` przed wdrożeniem, kroki w `scripts/smoke.mjs`; szczegóły w `CLAUDE.md`).
- `route.fetch()` z `route.abort()` odtwarza „zapisane, ale odpowiedź zginęła” wprost: zapasowa droga przez `page.request` nie była potrzebna. Przebieg zostawia po sobie przebudowane `dist/` z `dist/server/.dev.vars` wskazującym na lokalną bazę (bez klucza service-role) i wymaga lokalnego Chromium z `npx playwright install chromium`; na maszynie z proxy przechwytującym TLS pobranie wymagało `NODE_OPTIONS=--use-system-ca`.
- Poza zakresem etapu: utracona odpowiedź generatora i blokady między sekcjami nie mają testu w przeglądarce; synchronizacji kart nie ma z założenia (kliknięcie nie niesie numeru wersji), więc testy sprawdzają odmowę zatwierdzenia i generowania z nieaktualnej karty, nie synchronizację. Przyjęte luki: §7.
- **Etap 2** (zmiana `testing-silent-violations`, 2026-12-11): testy i jedna poprawka w kodzie produktu, bez migracji. Poprawka pochodzi z przeglądu implementacji: PostgREST pisze `*` w miejscu licznika, którego nie podał, `supabase-js` czyta to jako `NaN`, a `assertExactCount` i `countPendingRequests` przepuszczały to jak komplet; teraz odrzucają licznik, który nie jest liczbą całkowitą. Ten sam przegląd dodał asercje na parametrach zapytań, bo atrapa ich nie sprawdzała i pięć zepsuć przechodziło. W `rules.test.ts` doszły przypadki z dokumentów i na granicach (D7, D8, doba z art. 128 § 3, przerwa tygodniowa przy zmianie zagnieżdżonej), powstała atrapa bazy (§6.2) i testy trzech tras (zatwierdzenie, propozycja generatora, zgłoszenie nieobecności) oraz modułów `approvals`, `schedules` i `assignments`. `npm test` urósł z 33 plików i 2727 testów do 39 i 2811. D8 (nie ma zmian dzielonych) zapisano w `work-time-rules.md`, dwa wyjątki w §7.
- Przed etapem żaden test nie importował handlera trasy: po usunięciu nieobecności z trasy zatwierdzania przechodziły wszystkie testy, a trasa zatwierdzała zmianę w dniu zatwierdzonego urlopu. Baza reguł nie liczy, więc przed krytycznym naruszeniem chroni tylko trasa.
- Otwarte (H3), ani nie naprawione, ani nie przyjęte jako ryzyko: odczyty bez kontroli kompletności, czyli listy osadzone w `getSchedule`, `listSchedules`, `listScheduleVersions`, `schedule_summaries` we wpływie urlopu i `count ?? 0` w `absences.ts` oraz `assignments.ts`. Skutek tylko przy niskim hostowanym `max_rows`, którego wartości nie znamy.
- Poza zakresem etapu: gałęzie „nie sprawdzono” na stronach `.astro` nie mają testu, a `scripts/failing-supabase-proxy.mjs` psuje tylko całe `/rest/v1/*`, więc częściowej awarii nadal nie da.

## 7. What We Deliberately Don't Test

Wyłączenia pochodzą z dokumentów, nie z pytania 5 wywiadu (nie zostało zadane); autor przyjął je razem z briefem 2026-12-07.

- **Funkcje zaparkowane i gwarancja zgodności z prawem** — poza zakresem produktu. Re-evaluate if któraś trafi do roadmapy. (Source: PRD Non-Goals; roadmapa, Parked.)
- **Ryzyka przyjęte przez autora** — zatwierdzenie ze skróconą listą wskazań przez bezpośrednie wywołanie bazy, potwierdzanie ostrzeżeń samymi kluczami, narastanie starych zgłoszeń i odrzuconych wniosków, ręczne kliknięcie z nieaktualnej karty zapisane jako wygenerowane. Re-evaluate if autor cofnie którąś decyzję. (Source: `CLAUDE.md`.)
- **Trzy wąskie luki w spójności siatki, przyjęte przez autora 2026-12-07** — zapis propozycji generatora sprawdza aktualność strony i zapisuje bez blokady, więc zmiana między jednym a drugim nie zostanie wykryta; „Usuń wygenerowane” porównuje z siatką tylko liczbę wpisów, więc inny zestaw tej samej wielkości przejdzie; wyjście ze strony w trakcie zapisu nie zostało sprawdzone. Re-evaluate if autor cofnie którąś z tych decyzji. (Source: plan zmiany `testing-grid-consistency`; `CLAUDE.md`, akapit o wyniku zapisu w siatce.)
- **Przeładowanie po niepewnym zapisie może wyprzedzić ten zapis, przyjęte przez autora 2026-12-11** — gdy odpowiedź ginie albo strona porzuca zapis po 30 s, a zapis na serwerze jeszcze czeka (np. na blokadę), odczyt strony przechodzi i pokazuje stan sprzed zapisu, który wchodzi chwilę później. Zatwierdzenie i generowanie z takiego widoku są odrzucane. Nieodtworzone, wynika z kodu. Re-evaluate if zapis kliknięcia zacznie nieść numer wersji albo planista zgłosi wpis, którego strona nie pokazała. (Source: przegląd implementacji `testing-grid-consistency`, F4.)
- **Odpoczynek na styku dwóch grafików** — produkt go nie sprawdza i mówi o tym na stronie. Re-evaluate if reguły zaczną czytać sąsiedni grafik. (Source: `CLAUDE.md`; roadmapa, S-05.)
- **Akceptacja urlopu po sprawdzeniu tylko części grafików, przyjęte przez autora 2026-12-11** — gdy osoba ma zmiany w więcej niż 30 grafikach z okna wniosku, strona mówi, że sprawdzono pierwsze 30, a „Zaakceptuj” działa. To wyjątek od odpowiedzi na ryzyko #3 (niepełny odczyt blokuje nieodwracalną akcję) tylko dla tego limitu; nieudany albo obcięty odczyt nadal ma dawać „nie sprawdzono”. Re-evaluate if planista zobaczy tę uwagę w zwykłej pracy. (Source: plan zmiany `vacation-decision`; badanie etapu 2.)
- **Blokada „Zaakceptuj” po stronie serwera, przyjęte przez autora 2026-12-11** — gdy wpływu na grafik nie udało się sprawdzić, przycisk jest wyłączony tylko w przeglądarce; trasa decyzji wpływu nie czyta, więc testu takiej odmowy nie ma. Re-evaluate if o wniosku zacznie decydować coś innego niż jego strona. (Source: badanie etapu 2.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-07
- Stack versions last verified: 2026-12-07
- AI-native tool references last verified: 2026-12-07

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
