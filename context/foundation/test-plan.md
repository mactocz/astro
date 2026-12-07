# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-07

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

| #   | Phase name                    | Goal (one line)                                                                      | Risks covered     | Test types              | Status        | Change folder            |
| --- | ----------------------------- | ------------------------------------------------------------------------------------ | ----------------- | ----------------------- | ------------- | ------------------------ |
| 1   | Spójność siatki z bazą        | Dowieść, że planista nie zatwierdza ani nie traci tego, czego nie widzi na ekranie   | #1                | e2e (Playwright) + unit | change opened | testing-grid-consistency |
| 2   | Naruszenie nie znika po cichu | Dowieść, że reguły zgadzają się z dokumentem, a brak danych nie udaje braku naruszeń | #2, #3            | unit + integration      | not started   | —                        |
| 3   | Kompletna macierz dostępu     | Dowieść, że nowy obiekt bez zadeklarowanego dostępu dla każdej roli nie przechodzi   | #4                | integration             | not started   | —                        |
| 4   | Bramki jakości                | Utrwalić poziom w CI, przy commicie i przed wdrożeniem                               | #5, cross-cutting | gates                   | not started   | —                        |

## 4. Stack

Baza testów: `meaningful`. Vitest ma 32 pliki (co najmniej 765 przypadków), wszystkie w `src/lib/`; smoke test sprawdza HTTP, HTML i RLS. Wyspy i hooki React nie mają testów.

| Layer            | Tool                                           | Version        | Notes                                                             |
| ---------------- | ---------------------------------------------- | -------------- | ----------------------------------------------------------------- |
| unit             | Vitest w workerd (`@cloudflare/vitest-plugin`) | 5.0.5, 1.4.4   | testy obok kodu, nigdy w `src/pages/`                             |
| integration      | własny smoke test na lokalnym Supabase         | n/a            | `npm run smoke`; nigdy na produkcji                               |
| API / DB failure | `scripts/failing-supabase-proxy.mjs`           | n/a            | zastępczy serwer bazy, dziś używany ręcznie                       |
| e2e              | none yet — see Phase 1                         | —              | kandydat: `@playwright/test` (na npm 1.65.2, checked: 2026-12-07) |
| accessibility    | none                                           | —              | żaden etap tego planu jej nie dodaje                              |
| visual (ręczny)  | `scripts/start-page-shots.mjs`                 | n/a            | zrzuty do oceny człowieka, poza CI                                |
| static           | ESLint, `astro check`, TypeScript              | 10.10.0, 6.0.3 | Astro 7.3.2, React 19.3.0, Supabase CLI 2.117.0                   |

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

- TBD — see §3 Phase 2: wynik reguły wzięty z dokumentu wymagań, nie z kodu.

### 6.2 Adding an integration test

- TBD — see §3 Phase 2: błąd lub obcięcie odczytu daje „nie sprawdzono”, nigdy pusty wynik.

### 6.3 Adding an e2e test

- TBD — see §3 Phase 1: przerwany zapis w siatce, asercja na ekranie i w bazie.

### 6.4 Adding a test for a new table, function or endpoint

- TBD — see §3 Phase 3: zadeklarowane oczekiwanie dostępu dla każdej roli.

### 6.5 Releasing a change with a migration

- TBD — see §3 Phase 4: wydanie zatrzymane, gdy bazie brakuje migracji.

### 6.6 Per-rollout-phase notes

(Uzupełniane po każdym etapie.)

## 7. What We Deliberately Don't Test

Wyłączenia pochodzą z dokumentów, nie z pytania 5 wywiadu (nie zostało zadane); autor przyjął je razem z briefem 2026-12-07.

- **Funkcje zaparkowane i gwarancja zgodności z prawem** — poza zakresem produktu. Re-evaluate if któraś trafi do roadmapy. (Source: PRD Non-Goals; roadmapa, Parked.)
- **Ryzyka przyjęte przez autora** — zatwierdzenie ze skróconą listą wskazań przez bezpośrednie wywołanie bazy, potwierdzanie ostrzeżeń samymi kluczami, narastanie starych zgłoszeń i odrzuconych wniosków, ręczne kliknięcie z nieaktualnej karty zapisane jako wygenerowane. Re-evaluate if autor cofnie którąś decyzję. (Source: `CLAUDE.md`.)
- **Odpoczynek na styku dwóch grafików** — produkt go nie sprawdza i mówi o tym na stronie. Re-evaluate if reguły zaczną czytać sąsiedni grafik. (Source: `CLAUDE.md`; roadmapa, S-05.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-07
- Stack versions last verified: 2026-12-07
- AI-native tool references last verified: 2026-12-07

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
