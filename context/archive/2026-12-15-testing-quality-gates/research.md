---
date: 2026-12-15T09:35:24+01:00
researcher: Claude Code
git_commit: 038d71562f95604642395f9ba9e22853278da96b
branch: master
repository: mactocz/astro
topic: "Bramki jakości: e2e w CI, pre-commit, bramka migracji przed wdrożeniem i ręczne sprawdzenie po nim (etap 4 planu testów, ryzyko #5)"
tags: [research, testing, ci, quality-gates, husky, lint-staged, playwright, supabase, migrations, deployment, cloudflare]
status: partial
last_updated: 2026-12-15
last_updated_by: Claude Code
---

# Research: Bramki jakości (etap 4, ryzyko #5)

**Date**: 2026-12-15T09:35:24+01:00
**Researcher**: Claude Code
**Git Commit**: 038d71562f95604642395f9ba9e22853278da96b
**Branch**: master (kod produktu bez zmian lokalnych; niezatwierdzone są `context/foundation/test-plan.md` i folder tej zmiany)
**Repository**: mactocz/astro

## Research Question

Etap 4 z `context/foundation/test-plan.md` (§2 ryzyko #5, §5, `change.md`): jak utrwalić poziom testów w CI, przy commicie i przed wdrożeniem. Cztery elementy: (1) e2e siatki obsadzania w CI (dziś tylko lokalnie), (2) pre-commit z lint-staged (hook nie jest zainstalowany), (3) bramka migracji przed wdrożeniem (tylko do odczytu), (4) ręczne sprawdzenie po wdrożeniu (różnice ustawień hostowanego projektu). Plan każe podważyć „zielone CI to działająca produkcja” i zakazuje smoke testu na produkcji oraz lokalnej konfiguracji jako dowodu.

**Status: partial.** Produkcji i hostowanego projektu Supabase nie dotykałem (`context/deployment/deploy-plan.md` zastrzega, że agent niczego tam nie czyta ani nie zmienia), więc stan migracji i ustawień produkcji jest nieznany, a działanie poleceń `migration list --linked` i `db push --dry-run` na 2.117.0 nie zostało sprawdzone na hostowanej bazie. Szczegóły w „Open Questions”.

## Summary

1. **Wdrożenie jest ręczne i nic go nie wymusza.** W `ci.yml` są trzy joby (`ci`, `smoke`, `access`) i żaden nie woła `wrangler` (`.github/workflows/ci.yml:10,28,73`). Kolejność „migracja, potem kod” jest opisana w `deploy-plan.md` i w `CLAUDE.md`, a w sekcji Deployment pliku `README.md` są tylko `npm run build` i `npx wrangler deploy` (`README.md:246-262`). `package.json` nie ma skryptu `deploy` ani `predeploy` (`package.json:5-18`).
2. **Zielone CI dowodzi tylko świeżej bazy.** Joby `smoke` i `access` startują lokalny Supabase tym samym poleceniem `supabase start` (`ci.yml:45-49,88-91`), które stosuje migracje od zera: log joba `access` z przebiegu 49482991296 ma wiersze „Applying migration …” aż do `20261207120000_save_schedule_removal_token.sql`, a katalog `supabase/migrations` ma 17 plików. W krokach trzech jobów `ci.yml` nie ma polecenia, które czyta stan migracji hostowanego projektu. `deploy-plan.md` kończy się na S-15 (2026-12-03) i nie wspomina migracji `20261207120000` (0 trafień dla `20261207`, `removal_token`, `removalToken`), więc z repozytorium nie wynika, czy ta migracja jest na produkcji.
3. **Żaden job CI nie jest wymaganym sprawdzeniem.** Odczyt 2026-12-15: `GET /branches/master/protection` odpowiada 404 „Branch not protected”, a `GET /rulesets` zwraca `[]`. „required” w tabeli §5 planu testów jest konwencją, nie egzekwowaniem.
4. **e2e da się dodać do CI z istniejących części, ale jego czasu nikt nie zmierzył.** Zestaw to 10 testów w 3 plikach plus projekty `setup` i `cleanup`. Najbliższy wzorzec to job `access` (137 s: `npm ci` 35 s, `supabase start` 70 s, testy 20 s w przebiegu 49496422839). Brakuje Playwrighta w CI (instalacja przeglądarki) i pomiaru przebiegu.
5. **Pre-commit nie działa z trzech sprawdzonych powodów**, a jego włączenie ma dwa mierzalne koszty: jednorazowe ESLint na 4 plikach trwał 25,4 s, a Prettier zmieniłby dziś 65 z 148 śledzonych plików `*.md`, `*.json`, `*.css`.
6. **Dwa kanały, którymi hostowany projekt może się różnić od lokalnego, są udokumentowane w repozytorium lub u dostawcy**: ustawienia Auth (`otp_expiry`, potwierdzanie e-maili, `site_url`, szablony, SMTP) oraz uprawnienia domyślne nowych obiektów (zmiana Supabase z 2026-04-28 / 2026-05-30 / 2026-10-30). Ten drugi jest w repozytorium w większości zneutralizowany przez jawne `grant`/`revoke` w migracjach, z wyjątkiem roli `service_role`.

## Detailed Findings

### 1. Jak wygląda wdrożenie dziś (podstawa dla bramki migracji)

- **Ręczny przebieg.** Dla S-11 do S-15 `deploy-plan.md` każe autorowi (`[U]`) wykonać po kolei: `npx supabase migration list`, `npx supabase db push`, `npm run build`, `npx wrangler deploy` i sprawdzenie przy `wrangler tail` (np. S-13: `deploy-plan.md:461-463`; S-15: `deploy-plan.md:587-589`). Tak jest też zapisane w ostrzeżeniach „Run `npx supabase db push` before deploying” w `CLAUDE.md`.
- **Ślad stanu produkcji jest nierówny.** Wersji Workera nie zapisano przy S-11, S-12, S-13 i S-14 (`deploy-plan.md:351-352,424-425,477,538`), a przy S-15 zapisano `20691d38` (`deploy-plan.md:625`). Wyniki sprawdzeń opierają się na „potwierdzeniu autora”. Ostatni wpis pliku to 2026-12-03 (`git log -1`: `b245a00`), a migracja `20261207120000` powstała w commicie `d20691f` z 2026-12-08.
- **Sekrety GitHub.** `gh secret list` (tylko nazwy, 2026-12-15) pokazuje cztery: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `SUPABASE_KEY`, `SUPABASE_URL`. `git grep` po plikach śledzonych znajduje `CLOUDFLARE_*` tylko w `deploy-plan.md:76-77` i `infrastructure.md:88,121`, czyli jako opcję na przyszłość; żaden workflow ich nie używa. Sekretów `SUPABASE_ACCESS_TOKEN` i `SUPABASE_DB_PASSWORD` w tej liście nie ma. Zakres uprawnień tokenu Cloudflare jest nieznany.
- **Brak integracji z Cloudflare po stronie GitHuba.** Na commicie `HEAD` `check-runs` zawiera tylko `ci`, `access`, `smoke` (`gh api …/commits/<sha>/check-runs`). `environments` ma 0 pozycji, `deployments` 0. To nie dowodzi, że Workers Builds nie jest włączone w panelu Cloudflare, tylko że nie zgłasza się do GitHuba.
- **Rollback nie cofa schematu.** `infrastructure.md:94,105`: `wrangler rollback` cofa kod, a rejestr ryzyka zakłada „migracje wstecznie zgodne; nowy kod i migracja w osobnych wdrożeniach”.

**Dwa udokumentowane skutki złej kolejności** (kod przed migracją):

- *Głośny:* po migracji `20261207120000` „every save of a schedule, a new one too, fails with „Nie udało się zapisać” and stores nothing” (`CLAUDE.md`, akapit o removal token; `context/archive/2026-12-07-testing-grid-consistency/plan.md:351`).
- *Cichy:* przegląd `schedule-new-version` F1 (`context/archive/2026-11-29-schedule-new-version/reviews/impl-review.md:35-41`): bez migracji `my_schedule` nie zwraca `on_roster`, więc „każdy pracownik przeczytałby przy każdym tygodniu «nowa wersja Cię nie obejmuje», bez błędu i bez śladu w logach”. Naprawa jest w kodzie: `src/lib/my-schedule.ts:53-55` czyta brak pola jako stan sprzed wersji (`row.on_roster !== false`), test w `src/lib/my-schedule.test.ts:88`. Dotyczy tylko tego jednego odczytu; nie sprawdzałem pozostałych odczytów pod kątem cichej awarii.

### 2. Co może czytać bramka migracji (tylko do odczytu)

**Polecenia (CLI 2.117.0, `supabase … --help`, 2026-12-15):**

| Polecenie | Co robi wg pomocy | Czego potrzebuje |
| --- | --- | --- |
| `supabase migration list --linked` (albo `--db-url`) | „List local and remote migrations.” | połączenie z bazą: `--password` lub `SUPABASE_DB_PASSWORD`, projekt powiązany |
| `supabase db push --dry-run` | „Print the migrations that would be applied, but don't actually apply them.” | to samo; nie jest opisane w oficjalnych przykładach CI |
| `supabase db query --linked --file x.sql` | „Queries the linked project's database via Management API.” | `supabase login` (token dostępu); inna droga niż hasło bazy |

- **Poświadczenia w oficjalnym przepływie CI**: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`; po `db push` poradnik sugeruje `supabase migration list` do porównania wersji (strony [Managing Environments](https://supabase.com/docs/guides/deployment/managing-environments) i [CI/CD workflows](https://supabase.com/docs/guides/cli/cicd-workflows), wg wyniku wyszukiwania; stron nie czytałem w całości).
- **Z GitHub Actions** bezpośrednie połączenie z bazą (IPv6) nie jest osiągalne; dokumentacja Supabase wskazuje session pooler (port 5432, użytkownik `postgres.<ref>`) ([IPv4 i IPv6](https://supabase.com/docs/guides/troubleshooting/supabase--your-network-ipv4-and-ipv6-compatibility-cHe3BP)). To dotyczy tylko wariantu, w którym bramka biegnie w CI. Lokalnie `supabase/.temp/` zawiera `project-ref`, `linked-project.json` i `pooler-url` (zawartości nie czytałem), więc maszyna autora jest powiązana z projektem.
- **`--dry-run`**: wyszukiwanie nie znalazło dokumentacji tej flagi jako kroku CI. Zgłoszenie [supabase/cli#6036](https://github.com/supabase/cli/issues/6036) opisuje błąd „Remote migration versions not found in local migrations directory” przy mieszanych ośmio- i czternastocyfrowych wersjach w CLI 2.105.0. Wszystkie 17 plików tego repozytorium ma przedrostek czternastocyfrowy (`Get-ChildItem`, 17 z 17), więc ten wariant tu nie zachodzi.
- **Nieustalone:** czy `db push --dry-run` odświeża sekrety vault przed listą (pomoc `db push` mówi, że `db push` to robi, o `--dry-run` milczy; w `config.toml:50-51` sekcja `[db.vault]` jest zakomentowana), czy `migration list` wykrywa zmianę treści migracji o tej samej wersji. Oba punkty wymagają próby na hostowanym projekcie wykonanej przez autora.

**Gdzie bramka może stanąć.** Plan (§5) mówi „local”. Wdrożenie to dwa polecenia uruchamiane przez człowieka, więc skrypt `predeploy` w `package.json` zadziała tylko przy `npm run deploy`, a bezpośrednie `npx wrangler deploy` (jak w README i `deploy-plan.md`) go ominie. Z opisanych tu wariantów wymusza ją job wdrożeniowy w CI (sekrety Cloudflare są, sekretów Supabase brak) albo wspólna komenda, którą autor przyjmie jako jedyną drogę wdrożenia.

**Katalog dostępu na hostowanej bazie (możliwość, nie próba).** `tests/access/catalog.sql` to jedno zapytanie `select` po katalogach systemowych (`catalog.sql:1-3`; słowa `insert`, `update`, `grant` w pliku są nazwami uprawnień, nie poleceniami: `Select-String`, trafienia w liniach 15, 60, 70, 73). `readCatalog` ma na stałe `--local` (`tests/access/support/catalog.ts:89`) i wymaga `server_version_num` ≥ 170000 (`catalog.ts:67,103`), a test porównuje katalog z deklaracją w obie strony (`database-catalog.test.ts:17-18`). Gdyby to samo zapytanie puścić przez `db query --linked`, deklaracja (granty, polityki, `security definer`, funkcje) mogłaby służyć jako oczekiwanie wobec produkcji. Nie sprawdziłem, czy hostowany Postgres ma wersję 17 (`config.toml:34-36` mówi, że ma pasować do zdalnej), czy Management API przyjmie `--file` z tym zapytaniem ani jak wypada porównanie dla obiektów platformy.

### 3. Ustawienia hostowanego projektu, które różnią się od lokalnych

**Udokumentowane w repozytorium:**

- `otp_expiry`: hostowany projekt przyjął najwyżej 86400 s, a maile obiecywały 7 dni (przegląd `employee-invitation` F1: `context/archive/2026-11-05-employee-invitation/reviews/impl-review.md`, „The hosted project takes at most `otp_expiry = 86400`”); `config.toml:232-234` ma teraz 86400.
- Potwierdzanie e-maili: hostowany domyślnie wymaga, lokalnie `enable_confirmations = false` (`deploy-plan.md:55-57`; `config.toml:224`).
- `site_url` i adresy przekierowań w `config.toml:154,158` wskazują `localhost:4321`, a `config push` stosuje wartości z pliku. Pomoc `supabase config push` ostrzega, że bieg nieinteraktywny „defaults to proceeding” i może nadpisać ustawienia hostowane; `deploy-plan.md:249-253` każe najpierw przejrzeć różnicę.
- Szablony maili: „kod ich nie wdraża” (`deploy-plan.md:254-255`); własny SMTP jest warunkiem wdrożenia zaproszeń (`deploy-plan.md:256-261`).
- `max_rows`: lokalnie 1000 (`config.toml:18`); hostowana wartość nieznana (test-plan §6.6, punkt H3).
- `pg_graphql`, publikacja `supabase_realtime`, buckety: deklaracje zakładają „nie włączone / pusta / brak”; po włączeniu `pg_graphql` sonda funkcji `graphql_public.graphql` będzie czerwona (`tests/access/database-declaration.ts:608-618`; test-plan §6.6). Stan hostowany nieznany.

**Uprawnienia domyślne nowych obiektów (zmiana dostawcy).** Strony Supabase, odczytane przez podagenta `web-fetch` (relacja z drugiej ręki, cytaty krótkie):

- [Changelog 45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) (opublikowany 2026-04-28): od 2026-04-28 można tworzyć projekty, w których tabele w `public` nie są wystawione do Data API; „On May 30, 2026 this setting starts to become the default for all new projects”; „On October 30, 2026 the setting will be applied it to all existing projects”. Istniejące tabele zachowują granty, zmiana dotyczy nowych obiektów.
- Dawny domyślny zestaw to `select`, `insert`, `update`, `delete` dla `anon`, `authenticated` i `service_role`; SQL do odebrania ich w changelogu obejmuje także `service_role`.
- [Poradnik zabezpieczania Data API](https://supabase.com/docs/guides/api/hardening-data-api) zawiera zapytanie po `pg_default_acl` (rola `postgres`, schemat `public`), które pokazuje, co dostają nowe obiekty w danym projekcie, i zdanie, że domyślne uprawnienia „differ between projects, depending on when the project was created and its Data API settings”.
- Obie strony milczą o lokalnym stosie (`supabase start`) i o tym, czy po 2026-10-30 wdrożenie dobiegło końca; nie wiadomo więc, jaki zestaw ma projekt autora.

**Co to znaczy dla tego repozytorium (wniosek z kodu):**

- Lokalny stos dawał w badaniu z 2026-12-14 domyślnie `anon`, `authenticated` i `service_role` wszystko na tabelach oraz `EXECUTE` na funkcjach (`context/archive/2026-12-14-testing-access-matrix/research.md:92`, `pg_default_acl` lokalnej bazy); od tego czasu nie sprawdzałem ponownie.
- Migracje robią `revoke all … from anon, authenticated` i jawne `grant … to authenticated` dla 11 relacji, a dla funkcji `revoke execute … from public, anon` i `grant execute … to authenticated` (grep po `supabase/migrations`, np. `20261028085831_employees.sql:40-41`, `20261202120000_vacation_decisions.sql:56-57`). Migracja, która zapomni `grant`, wywróci lokalnie test katalogu, bo deklaracja jest jawna (`database-catalog.test.ts:17-18`), więc kierunek „hostowany bez domyślnych grantów, lokalny z nimi” jest dla ról `anon` i `authenticated` pokryty.
- **Luka: `service_role`.** Żadna migracja nie wspomina `service_role` (grep: 0 trafień w `supabase/migrations`), a typ katalogu zna tylko role `anon` i `authenticated` (`catalog.ts:7`). Plan etapu 3 wykluczył uprawnienia `service_role` (`context/archive/2026-12-14-testing-access-matrix/plan-brief.md:37`). Jedyna trasa aplikacji z kluczem service-role to zaproszenie (`src/pages/api/employees/[id]/invite.ts`, `CLAUDE.md`), która zapisuje `employees.user_id` i `invited_at`; `employees` powstała w migracji z 2026-10-28, czyli przed 2026-10-30, a przepływ zaproszenia potwierdził autor na produkcji (`deploy-plan.md:347-357`, wynik S-11). Nie ma więc dowodu na bieżący problem, a pozostaje nieznane, czy tabele późniejsze mają granty dla `service_role`; aplikacja nie czyta ich tym kluczem.

**Sprawdzenia, które da się wykonać tylko do odczytu** (kandydaci na listę po wdrożeniu, wszystkie wymagają autora): zapytanie `pg_default_acl` z poradnika; `catalog.sql` w SQL Editor lub przez `db query --linked`; `select extname from pg_extension` (czy jest `pg_graphql`); `storage.buckets`; `pg_publication_tables`; ustawienia Auth i API w panelu (`otp_expiry`, potwierdzanie, SMTP, `site_url`, `max_rows`). Nie uruchamiać `npm run smoke` na produkcji (`deploy-plan.md:63-64,268-269`; skrypt i `scripts/local-supabase.mjs:24-26` odmawiają hosta innego niż lokalny).

### 4. e2e siatki w CI

- **Stan.** `ci.yml` nie zawiera Playwrighta; `CLAUDE.md` (Commands) mówi, że e2e „is not part of CI yet (stage 4 of the test plan)”. Testy: `e2e/refused-click.spec.ts` (2), `e2e/second-tab.spec.ts` (1), `e2e/uncertain-save.spec.ts` (7), razem 10 (`Grep` po `test(`), plus projekty `setup` i `cleanup` (`playwright.config.ts:21-29`).
- **Wejścia.** `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` lokalnego stosu (`e2e/support/database.ts:11`); host inny niż `127.0.0.1` i `localhost` kończy przebieg (`scripts/local-supabase.mjs:24-26`). Przeglądarka: `npx playwright install chromium` (wersja pakietu 1.65.2). W CI nie sprawdzano, czy na `ubuntu-latest` potrzebne są też zależności systemowe.
- **Serwer.** `playwright.config.ts:30-37` uruchamia `scripts/e2e-server.mjs`, który buduje aplikację, nadpisuje `dist/server/.dev.vars` samymi dwiema lokalnymi wartościami i serwuje na porcie 4322 (`e2e-server.mjs:49-67`), z limitem startu 240 s. Test dostępu używa tego samego skryptu na porcie 4323 (`CLAUDE.md`).
- **Ustawienia już gotowe na CI:** `forbidOnly: Boolean(process.env.CI)` (`playwright.config.ts:18`), `workers: 1`. Brak `retries`, reporter `list`, ślad `retain-on-failure` trafia do `test-results/` (w `.gitignore`), więc po czerwonym przebiegu w CI bez przesłania artefaktu nie ma śladu do obejrzenia (wniosek).
- **Limit logowań.** Lokalne Auth: 30 logowań na 5 minut na adres IP (`config.toml:204-205`). Przebieg e2e loguje jednego planistę przez aplikację (`e2e/auth.setup.ts:8-17`, konto tworzone kluczem service-role), a przebieg `test:access` zużywa około 14 (`CLAUDE.md`). Razem około 15 przy jednym stosie (wniosek z tych liczb); `smoke` zużywa „nearly all” 30, dlatego `access` ma osobny job (`ci.yml:68-72`).
- **Warianty dla planu** (czasy to pomiary z przebiegu 49496422839, e2e nie mierzono):
  - *Osobny job `e2e`*: własny `supabase start` (70 s) i `npm ci` (35–59 s) w równoległym biegu; czas ścienny ogranicza najwolniejszy job (`smoke` 196 s), o ile e2e się w nim zmieści.
  - *Dodatkowy krok w jobie `access`*: oszczędza drugi start stosu, ale wydłuża ten job o instalację Chromium, build (`e2e-server` buduje ponownie) i testy, a awaria jednego kroku zasłania wynik drugiego (wniosek).
- **Niestabilność infrastruktury.** W 12 ostatnich przebiegach (`gh run list --limit 12`) jeden zakończył się czerwono: push na `master` po PR #40, przebieg 49482991296, job `access`, krok „Start local Supabase”, błąd Dockera „failed to set up container networking … supabase_inbucket”; ten sam kod był zielony w przebiegu PR (49482197044). Każdy dodatkowy job z własnym `supabase start` zwiększa liczbę takich uruchomień (wniosek z jednej obserwacji). Log zawiera też ostrzeżenie, że akcje `checkout@v4`, `setup-node@v4` i `supabase/setup-cli@v1` celują w Node.js 20 i są wymuszane na 24, oraz że jest nowszy Supabase CLI (v3.6.0 przy przypiętym 2.117.0).

### 5. Pre-commit (husky + lint-staged)

- **Dlaczego nie działa (sprawdzone 2026-12-15):** (a) `git config --get core.hooksPath` nic nie zwraca; (b) w `.husky/` jest tylko `pre-commit` (16 bajtów: `npx lint-staged`), nie ma `.husky/_`; (c) `package.json:5-18` nie ma skryptu `prepare`. `AGENTS.md:53` mówi to wprost („inactive until `npx husky` is run”), a `CLAUDE.md` opisuje hook jako działający. Historia: `.husky/pre-commit` pochodzi z pierwszego commita szablonu (`ed55fa1`), `git log -S'"prepare"'` w `package.json` nic nie znajduje.
- **Zachowanie husky 9.1.7 (próba w tymczasowym repozytorium, ten sam `node_modules/husky/index.js`):**
  - po uruchomieniu husky w głównym repozytorium `core.hooksPath` = `.husky/_` i hook uruchomił się przy commicie (1 wpis w dzienniku);
  - worktree utworzony później dziedziczy `core.hooksPath` (wspólna konfiguracja), ale nie ma `.husky/_` (katalog ma własny `.gitignore` z `*`), więc commit w nim nie uruchomił hooka (0 wpisów) aż do ponownego uruchomienia husky w tym worktree (wtedy 1 wpis);
  - bez katalogu `.git` husky zwraca tekst „.git can't be found” i nie rzuca wyjątku (`node_modules/husky/index.js:11`), więc `"prepare": "husky"` nie zepsuje instalacji bez `.git`.
  Wniosek z tej próby (Windows, git z tego komputera): skrypt `prepare` aktywowałby hook przy `npm install` lub `npm ci` w checkoucie, w którym je uruchomiono, a worktree bez takiej instalacji commitowałby bez hooka i bez komunikatu. To ważne, bo repozytorium używa worktree (pamięć projektu: hook nie działa „w głównym checkoucie i każdym worktree”).
- **Koszt czasu:** `npx eslint` na 4 plikach (`rules.ts`, `absence.ts`, `AssignmentGrid.tsx`, `absences/index.astro`) zajął 25,4 s, jeden pomiar, zimny start, reguły typowane (`eslint.config.js:17,20`: `strictTypeChecked` i `projectService`). W CI cały `npm run lint` to 31 s (przebieg 49496422839). Wcześniejsza decyzja: hook ma być szybki i bez testów (`context/archive/2026-10-16-rules-verification-harness/plan.md:38`).
- **Koszt formatowania:** konfiguracja `lint-staged` uruchamia `prettier --write` na `*.{json,css,md}` (`package.json:65-72`). `prettier --list-different` na 148 śledzonych plikach tych typów wskazuje 65 do zmiany: 8 poza archiwum (`CLAUDE.md`, `context/changes/bootstrap-verification/verification.md`, `context/deployment/deploy-plan.md`, `context/foundation/{infrastructure,prd,roadmap,shape-notes,work-time-rules}.md`) i 57 w `context/archive/`. `README.md`, `AGENTS.md` i `test-plan.md` przechodzą. Notatka pamięci z 2026-12-03 (README nie przechodził) jest nieaktualna co do README. Skutek aktywacji: commit, który dotyka jednego z tych plików, przepisałby go całego przez Prettiera (wniosek z konfiguracji).
- **CI nie sprawdza formatu `md/json/css`.** Kroki jobu `ci` to `lint` (ESLint), `astro check`, `npm test`, `build` (`ci.yml:18-26`); `eslint-plugin-prettier` obejmuje pliki, które ESLint lintuje (`eslint.config.js:4`), a nie `md/json/css`. Nigdzie poza hookiem Prettier tych plików nie sprawdza.
- Konfiguracja `lint-staged` nie obejmuje `*.mjs` ani `*.js` (`package.json:66-71`), więc `scripts/*.mjs` nie byłyby lintowane przy commicie. Zainstalowane: `lint-staged` 16.4.0, `husky` 9.1.7.

### 6. Sekrety w CI

- Job `ci` przekazuje do `npm run build` sekrety `SUPABASE_URL` i `SUPABASE_KEY` (`ci.yml:23-26`); `smoke` i `access` używają tylko stosu lokalnego i według komentarza nie korzystają z sekretów repozytorium (`ci.yml:94-97`). Przeczytałem wszystkie kroki trzech jobów: żaden nie wywołuje polecenia Supabase CLI wobec projektu hostowanego.

## Code References

- `.github/workflows/ci.yml:10-26` – job `ci` (lint, astro check, test, build z sekretami)
- `.github/workflows/ci.yml:28-66` – job `smoke`; `:68-99` – job `access`, uzasadnienie osobnego stosu
- `package.json:5-18` – skrypty (brak `prepare`, `deploy`, `predeploy`); `:65-72` – `lint-staged`
- `.husky/pre-commit` – `npx lint-staged` (16 bajtów, brak `.husky/_`)
- `node_modules/husky/index.js:9-24` – co robi husky 9.1.7
- `playwright.config.ts:12-37` – NO_PROXY, `forbidOnly`, projekty, `webServer`
- `scripts/e2e-server.mjs:49-67` – build, nadpisanie `.dev.vars`, serwer na 4322/4323
- `scripts/local-supabase.mjs:13-28` – odmowa hosta innego niż lokalny
- `e2e/auth.setup.ts:8-20`, `e2e/support/database.ts:11,37-49` – jedno logowanie, konto kluczem service-role
- `tests/access/catalog.sql:1-3`, `tests/access/support/catalog.ts:7,67,89,103` – katalog tylko do odczytu, na stałe `--local`
- `tests/access/database-catalog.test.ts:17-18` – porównanie katalogu z deklaracją w obie strony
- `supabase/config.toml:13,18,34-36,154,158,204-205,224,232-234` – ustawienia lokalne, które różnią się od hostowanych lub je ograniczają
- `supabase/migrations/*.sql` – 17 plików, jawne `revoke`/`grant` dla `authenticated`, 0 wzmianek o `service_role`
- `src/lib/my-schedule.ts:53-55` – tolerancja braku `on_roster` (cichy skutek złej kolejności, naprawiony)
- `context/deployment/deploy-plan.md:23-673` – kroki ręczne i wyniki wdrożeń do S-15
- `context/foundation/infrastructure.md:88,94,105,121` – brak kroku wdrożenia w CI, rollback a schemat

## Architecture Insights

- Plan §5 rozróżnia bramki „local” i „CI”, ale w repozytorium nic nie odróżnia bramki wymaganej od informacyjnej: brak ochrony gałęzi, brak skryptu wdrożeniowego, brak jobu wdrożeniowego. Bez ochrony gałęzi i wspólnej komendy wdrożenia bramki e2e, migracji i pre-commit zależą od nawyku autora (wniosek z tych braków).
- Lokalny stos i CI są „zbyt gościnne” wobec migracji w jednym kierunku (w jobach `smoke` i `access` baza jest świeża, a lokalne domyślne granty szerokie) i „za ciasne” w drugim (hostowany projekt ma historię migracji, ustawienia Auth i API, które config.toml tylko opisuje). Bramka migracji i lista po wdrożeniu mają pokryć ten drugi kierunek; test dostępu pokrywa kierunek granty–deklaracja.
- Katalog dostępu (`catalog.sql` plus deklaracja) jest już gotowym, deklaratywnym opisem tego, co powinna mieć produkcja; to najtańsza droga do zamiany części ręcznej listy w kontrolę, jeśli autor zaakceptuje uruchamianie jej na hostowanej bazie.

## Historical Context (from prior changes)

Każde zdanie oceniono osobno.

- `context/foundation/infrastructure.md:80,105` – pre-mortem „po `wrangler rollback` baza miała już nowszą migrację”: **potwierdzone co do mechanizmu** (rollback cofa tylko kod, `infrastructure.md:94`); co do tego, czy takie zdarzenie wystąpiło, repozytorium nie ma śladu.
- `infrastructure.md:88` – „brak kroku wdrożenia w CI”: **nadal prawdziwe** (`ci.yml` ma 3 joby bez wdrożenia, 2026-12-15).
- `deploy-plan.md:76-77` – automatyczne wdrożenie jako „decyzja po udanym ręcznym wdrożeniu”: **otwarte**; w `deploy-plan.md` jest zapis co najmniej 10 ręcznych wdrożeń z wynikiem (od 2026-10-14 do 2026-12-03: pierwsze, po S-05, S-07, S-08, S-09, S-11, S-12, S-13, S-14, S-15), zapisanej decyzji o automatyzacji nie znalazłem w odczytanych plikach (`deploy-plan.md`, `infrastructure.md`, `test-plan.md`, `CLAUDE.md`), a sekrety Cloudflare są w GitHubie.
- `context/archive/2026-10-16-rules-verification-harness/plan.md:38` – „żadnego hooka pre-commit z testami (hook jest nieaktywny, a lint-staged ma zostać szybki)”: **nadal obowiązuje jako ograniczenie** (hook nieaktywny; pomiar 25,4 s pokazuje, że „szybki” jest względne).
- `context/archive/2026-12-14-testing-access-matrix/plan.md:36` – „ustawienia hostowanego projektu: etap 4 i ryzyko #5”: **potwierdzone**, nic z tego nie zostało dotąd zbadane.
- Notatka pamięci „pre-commit-hooks-not-installed” (2026-12-03): **potwierdzona** w trzech warunkach, **nieaktualna** co do tego, że README nie przechodzi Prettiera.
- Test-plan §6.5 („Releasing a change with a migration”) to dziś „TBD”: tu powstanie przepis.

## Related Research

- `context/archive/2026-12-14-testing-access-matrix/research.md` – katalog bazy, deklaracje, domyślne granty lokalnie (linia 92), sekcja „Nie sprawdzone: ustawienia hostowanego projektu”.
- `context/archive/2026-12-07-testing-grid-consistency/research.md` i `plan.md` – infrastruktura e2e (§6.3) i migracja z odciskiem zestawu, której wdrożenie opisano tylko jako „`db push` przed wdrożeniem”.
- `context/archive/2026-12-11-testing-silent-violations/research.md` – zasada „nie sprawdzono” zamiast pustego wyniku (stosuje się też do bramki migracji: bramka, która nie może odczytać stanu, ma kończyć się „nie sprawdzono”, nie zielenią).

## Open Questions

Decyzje dla autora przed planem (z rekomendacją tam, gdzie dowody ją podpierają):

1. **Kto uruchamia bramkę migracji i jak ją wymusić?** Warianty: (a) skrypt lokalny wołany przez wspólną komendę wdrożenia (np. `npm run deploy` z `predeploy`; ominie go `npx wrangler deploy`); (b) job wdrożeniowy w CI (potrzebne `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` i session pooler; sekrety Cloudflare są); (c) tylko lista w dokumencie (stan dzisiejszy). Rekomendacja: (a) jako minimum zgodne z §5 planu, bo nie wymaga nowych sekretów w GitHubie i nie rozszerza dostępu CI do produkcji; decyzja o (b) należy do autora.
2. **Próba na hostowanym projekcie (wykonuje autor):** `npx supabase migration list --linked` i, osobno, `npx supabase db push --dry-run` na 2.117.0: czy działają tylko do odczytu, co wypisują dla stanu zgodnego i niezgodnego, czy `--dry-run` dotyka vault. Bez tego plan nie zna kształtu wyjścia, na którym bramka ma się oprzeć. Dla bramki „nie sprawdzono, gdy brak dostępu” potrzebny jest też kod wyjścia przy braku hasła.
3. **Czy jest już na produkcji migracja `20261207120000`?** Repozytorium tego nie rozstrzyga (patrz Summary 2). Wynik próby z pkt 2 to rozstrzygnie bez zmian na produkcji.
4. **Stan uprawnień domyślnych hostowanego projektu** (zapytanie z poradnika Supabase) i **czy katalog dostępu ma biec także na hostowanej bazie** (`db query --linked`). Rekomendacja: najpierw jednorazowy odczyt przez autora; dopiero po zobaczeniu różnic decydować, czy zamieniać go w stałą kontrolę.
5. **Ochrona gałęzi `master`** (wymagane `ci`, `smoke`, `access`, a po etapie 4 `e2e`): poza listą w `change.md`, ale bez niej „required” w §5 nic nie znaczy. Czy wchodzi w zakres etapu 4?
6. **e2e w CI: osobny job czy krok w `access`**, oraz artefakt śladu przy porażce. Czasu przebiegu e2e nikt nie zmierzył; pierwszy przebieg w CI da pomiar (limit startu serwera to 240 s).
7. **Pre-commit: czy włączać z `prettier --write` na `*.md`?** Opcje: (a) `"prepare": "husky"` i jednorazowy commit formatujący 8 plików spoza archiwum; (b) zawęzić `lint-staged` do ESLinta na `*.{ts,tsx,astro}` i dodać `.prettierignore` dla `context/archive/`; (c) zostawić hook wyłączony i przenieść sprawdzenie `prettier --check` do CI. Należy też zdecydować o worktree: hook działa w nim dopiero po instalacji.
8. **Wersje wykonawcze CI:** ostrzeżenie o Node.js 20 w akcjach i nowszy CLI Supabase (v3.6.0) mogą zmienić kształt poleceń użytych w bramce; pin 2.117.0 jest w `ci.yml:42,85` i w `package-lock.json`.

Nie sprawdzone: zachowanie Workers Builds (czy jest włączone w panelu Cloudflare), uprawnienia tokenu `CLOUDFLARE_API_TOKEN`, czas przebiegu e2e w CI, wersja Postgresa hostowanego projektu, to, czy `supabase db query --linked` przyjmuje `catalog.sql`, hostowane wartości `max_rows` i ustawień Auth/API, a także inne niż `my_schedule` odczyty pod kątem cichej awarii przy brakującej migracji.

## Sources

- [Supabase: Managing Environments](https://supabase.com/docs/guides/deployment/managing-environments) i [CI/CD workflows](https://supabase.com/docs/guides/cli/cicd-workflows) (z wyszukiwania; nie czytane w całości)
- [Supabase: IPv4 i IPv6 compatibility](https://supabase.com/docs/guides/troubleshooting/supabase--your-network-ipv4-and-ipv6-compatibility-cHe3BP) (z wyszukiwania)
- [supabase/cli#6036: `db push --dry-run` i mieszane wersje](https://github.com/supabase/cli/issues/6036) (z wyszukiwania)
- [Changelog 45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically) i [Securing your API](https://supabase.com/docs/guides/api/hardening-data-api) (odczyt przez podagenta, relacja z drugiej ręki)
