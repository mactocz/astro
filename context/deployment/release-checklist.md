# Lista kontrolna wydania

Jedno miejsce z kolejnością wydania Shiftly na produkcję (Worker `shiftly` na Cloudflare, hostowany projekt Supabase): co sprawdzić przed wdrożeniem, jak je zrobić, co odczytać po nim i gdzie zapisać wynik. Przechodzi ją **autor** przy każdym wydaniu. Pola `- [ ]` zaznaczaj w kopii (szablon zapisu jest w sekcji 6), ten plik zostaje czysty.

**Agent niczego nie wdraża i niczego nie zmienia na produkcji:** nie uruchamia `npm run deploy`, `npx wrangler deploy`, `npx wrangler rollback`, `npx supabase db push` ani `npx supabase config push`. Może przygotować odczyty z sekcji 3 i porównać ich wyniki.

To jest obowiązująca kolejność dla kolejnych wydań. Historia wydań S-05 do S-15 i ich kroki jednorazowe (pierwsze wdrożenie, sekrety, własny nadawca SMTP, sprzątanie danych testowych) zostają w `context/deployment/deploy-plan.md`. Uzasadnienie bramek i przepis wydania zmiany z migracją: §5 i §6.5 w `context/foundation/test-plan.md`.

Ostatnia aktualizacja: 2026-12-15.

## 1. Przed wdrożeniem

- [ ] Zmiana jest scalona do `master`, a ostatni przebieg CI na `master` ma cztery zielone joby: `ci`, `smoke`, `access` i `e2e` (zakładka Actions na GitHubie). Od 2026-12-15 `master` ma ochronę gałęzi i te cztery sprawdzenia są wymagane (sekcja 8, §5 planu testów); administrator może scalić mimo czerwonego, więc czerwony job nadal czytasz, a nie omijasz.
  - Czerwony job z powodu infrastruktury (np. start Dockera w kroku `supabase start`: „failed to set up container networking”, przebieg 49482991296 w jobie `access` i przebieg 49534213843 w jobie `smoke`) uruchom ponownie. Czerwony z powodu testu jest znaleziskiem, nie powodem do ponawiania.
  - Zielone CI dowodzi tylko tego, że migracje stosują się na świeżej bazie i że kod przechodzi swoje testy. Hostowany projekt sprawdza dalszy ciąg tej listy.
- [ ] `git pull` na `master` w głównym checkoucie: wdrażasz kod, który przeszedł CI, a nie lokalną gałąź.
- [ ] Które migracje ma produkcja:

  ```powershell
  npx supabase migration list --linked
  ```

  Wiersz z pustą kolumną `Remote` to migracja, której produkcja nie ma. Polecenie tylko czyta i działa na zapisanym `npx supabase login` (hasło do bazy nie jest potrzebne).

- [ ] Gdy czegoś brakuje, **autor** stosuje migracje **przed** kodem:

  ```powershell
  npx supabase db push
  ```

  `db push` stosuje naraz wszystkie brakujące migracje i zapisuje w produkcyjnej bazie, więc najpierw przeczytaj, co robią. Sprawdź też, czy stary kod działa na nowym schemacie: między `db push` a wdrożeniem kodu produkcja pracuje na starym kodzie z nowym schematem. Gdy migracja usuwa starą sygnaturę funkcji (tak było z `save_schedule`), kod wdrażasz zaraz po niej. Co psuje się w takim oknie dla dotychczasowych migracji, opisują sekcje „Wycofanie” w `deploy-plan.md`.

- [ ] Bramka migracji (tylko odczyt):

  ```powershell
  npm run deploy:check
  ```

  Porównuje wersje (14 cyfr) z `supabase/migrations/*.sql` z historią migracji projektu. Kod wyjścia:

  | Kod | Znaczenie                                                                                                                                                                                                                                                                                         | Co robisz                                                                                                                               |
  | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
  | 0   | Każda lokalna migracja jest zastosowana. Wersja tylko na produkcji daje OSTRZEŻENIE i też kończy się kodem 0.                                                                                                                                                                                     | Wdrażaj. Ostrzeżenie: sekcja 7 (oczekiwane po cofnięciu kodu albo przy wdrożeniu ze starego checkoutu); sprawdź, które z dwóch to jest. |
  | 1   | FAIL: wypisuje brakujące wersje i nazwy plików.                                                                                                                                                                                                                                                   | `npx supabase db push` (autor), potem `npm run deploy:check` jeszcze raz.                                                               |
  | 2   | „not checked”: błąd CLI (np. wygasłe lub nieważne logowanie, `401 Invalid access token`), brak sieci, przekroczony limit 60 s, wyjście, którego bramka nie rozumie, wersja inna niż 14 cyfr po którejkolwiek stronie, pusty katalog migracji, awaria samego skryptu. Nic nie wiadomo o projekcie. | To nigdy nie jest zielone. Usuń przyczynę (np. `npx supabase login`) i uruchom jeszcze raz.                                             |

  Pierwsza i ostatnia linia wyniku to `Linked project: <ref>` i `Project checked: <ref>`: ref z `supabase/.temp/project-ref`, odczytany na tej maszynie i nigdzie niewysyłany. Porównaj go z projektem, którego używa Worker (panel Supabase, Project Settings, General, Reference ID; to też pierwszy człon adresu `SUPABASE_URL`), zanim uznasz OK, bo bramka pyta o projekt, z którym ostatnio zrobiono `supabase link`.

  Czego bramka nie robi:
  - Nie sprawdza, że linkowany projekt to ten z Workera: robisz to ty, porównując ref (akapit wyżej).
  - Porównuje wersje, nie treść. Migracja zmieniona po zastosowaniu przejdzie z kodem 0, a zmiana nie trafi na produkcję. Zmianę schematu rób nową migracją.
  - Działa tylko tam, gdzie zrobiono `supabase login` (maszyna autora). W CI nie ma jobu wdrożeniowego ani poświadczenia Supabase, które czyta lub zapisuje produkcję (ani hasła do bazy, ani tokenu dostępu, ani klucza service-role); job `ci` ma tylko adres projektu i klucz anon, do budowania.
  - Nie zatrzyma zwykłego `npx wrangler deploy`, bo go nie uruchamia.
  - CLI wypisuje „Initialising login role...”: prosi platformę o krótkotrwałą rolę logowania do bazy. Dla danych i schematu to odczyt, ale samo połączenie nie jest zwykłym zapytaniem.

- [ ] Wydanie:

  ```powershell
  npm run deploy
  ```

  To `npm run deploy:check && npm run build && wrangler deploy`: bramka idzie pierwsza, więc czerwony wynik nie marnuje budowania, a kod 1 albo 2 zatrzymuje wdrożenie. Osobne `npm run deploy:check` wcześniej służy do tego, żeby zobaczyć wynik przed wydaniem i zapisać go (sekcja 6).

- [ ] `wrangler deploy` przepisuje formatowanie `wrangler.jsonc` bez zmiany treści. Najpierw obejrzyj różnicę (`git diff wrangler.jsonc`) i odrzuć ją tylko wtedy, gdy to samo formatowanie: `git restore` kasuje też zamierzoną zmianę tego pliku. Zmiany formatowania nie commituj:

  ```powershell
  git diff wrangler.jsonc
  git restore wrangler.jsonc
  ```

Czego nie robić:

- **`npm run smoke` na produkcji.** Skrypt tworzy konta `@example.com` i używa klucza service-role (odbicia maili szkodzą reputacji nadawcy i zjadają limit) oraz odmawia hosta innego niż lokalny.
- **`npx supabase config push` bez `npx supabase config diff`.** `supabase/config.toml` ma `site_url` i adresy przekierowań na `http://localhost:4321`, a `config push` stosuje wartości z pliku i uruchomiony nieinteraktywnie nie pyta. Najpierw przeczytaj `config diff`; szablony maili z `supabase/templates/` wkleja się w panelu, bo kod ich nie wdraża.
- **Zwykłe `npx wrangler deploy` jako wydanie.** Omija bramkę. Używaj `npm run deploy`.
- **`npx wrangler secret bulk .dev.vars`.** Plik ma wartości lokalnego Supabase, w tym jego klucz service-role. Sekrety wpisuj pojedynczo (`npx wrangler secret put <NAZWA>`), poza czatem i repozytorium.
- **Edytowanie migracji, która jest już zastosowana.** Patrz wyżej: bramka tego nie zauważy.

## 2. Po wdrożeniu

- [ ] Wersja Workera. Zapisz identyfikator wersji aktywnej (100%) w zapisie wydania; przy S-11 do S-14 go nie zapisano, a bez niego nie wiadomo, do czego wracać:

  ```powershell
  npx wrangler deployments list --name shiftly
  ```

- [ ] Próbka logów przy wypróbowaniu zmiany (punkt niżej), około 10 do 15 żądań. Przerwij `Ctrl+C`:

  ```powershell
  npx wrangler tail shiftly --format json | Out-File -Encoding utf8 $env:TEMP\tail-po.json
  ```

  Czytasz pola `outcome` (oczekiwane `ok`; `exceededCpu` albo błąd 1102 to wyzwalacz powrotu do planu Paid z sekcji „Decyzja o planie konta” w `deploy-plan.md`) i `cpuTime` (limit planu Workers Free to 10 ms; zapisz medianę i najwyższą wartość). Plik zawiera dane żądań produkcyjnych: adresy żądań z parametrami zapytania, więc także link z zaproszenia otwarty w czasie nasłuchu (`/auth/set-password?token_hash=...`, poświadczenie jednorazowe, ważne 24 godziny), a możliwe że też nagłówki i ciasteczka (nie sprawdzono, czy `wrangler tail` je ukrywa). Nie dodawaj go do repozytorium i usuń go z `$env:TEMP` zaraz po odczycie:

  ```powershell
  Remove-Item $env:TEMP\tail-po.json
  ```

- [ ] Przejście przez zmienioną funkcję na koncie testowym (konto planisty, a gdy zmiana dotyczy pracownika, także konto pracownika, do którego masz dostęp), przy włączonym `tail`. Test na prawdziwych danych: zatwierdzonego grafiku aplikacja nie usunie, więc zapisz, co po teście zostaje, albo usuń to w SQL Editor (kroki w `deploy-plan.md`, sekcja „Nowa wersja grafiku (S-12)”, krok 5).
- [ ] Odczyty z sekcji 3 i porównanie ustawień z sekcji 4: przy wydaniu, które dodało obiekt w bazie albo zmieniło konfigurację Auth lub API, oraz przy pierwszym wydaniu po tej liście (sekcja 4 czeka na uzupełnienie).

## 3. Odczyty tylko do odczytu w SQL Editor

Każde zapytanie to pojedynczy `select`. Uruchamiasz je w SQL Editor hostowanego projektu. To samo zrobi `npx supabase db query --linked --file <plik>` na tym samym zapisanym logowaniu, gdy zapytanie jest w pliku (jeden `select` na plik). Wyniki nie zawierają sekretów, ale przed wklejeniem do rozmowy lub notatek sprawdź, że nie ma w nich adresu projektu ani tokenu. Wynik porównaj z sekcją 5.

Wersja serwera. Zapytanie katalogu (poniżej) używa uprawnienia `MAINTAIN`, które istnieje od Postgresa 17 (`170000`), więc zacznij od tego; przy mniejszej wartości nie uruchamiaj katalogu:

```sql
select current_setting('server_version_num')::int as server_version_num;
```

Uprawnienia domyślne nowych obiektów w schemacie `public` (co dostają `anon`, `authenticated` i `service_role` po utworzeniu tabeli, sekwencji lub funkcji):

```sql
select defaclrole::regrole::text as owner,
       defaclobjtype as object_type,
       defaclacl::text as acl
from pg_default_acl
where defaclnamespace = 'public'::regnamespace
order by 1, 2;
```

Rozszerzenia (czy jest `pg_graphql`):

```sql
select extname, extversion from pg_extension order by extname;
```

Publikacje:

```sql
select pubname, schemaname, tablename from pg_publication_tables order by 1, 2, 3;
```

Czy istnieje tabela bucketów:

```sql
select to_regclass('storage.buckets') is not null as storage_buckets_exists;
```

Buckety, tylko gdy poprzednie zapytanie zwróciło `true`:

```sql
select id, public from storage.buckets order by id;
```

Katalog dostępu (granty do poziomu kolumny, RLS, `security_invoker`, funkcje z `EXECUTE` i `security definer`, wyzwalacze, polityki w pełnej treści, publikacje, buckety w schematach `public` i `graphql_public`) to jedno zapytanie w pliku `tests/access/catalog.sql`. Odczytaj je z produkcji i lokalnie i porównaj oba dokumenty (porównanie może zrobić agent; pliki trzymaj poza repozytorium):

```powershell
npx supabase db query --linked --file tests/access/catalog.sql --output-format json | Out-File -Encoding utf8 $env:TEMP\hosted-catalog.json
npx supabase db query --local --file tests/access/catalog.sql --output-format json | Out-File -Encoding utf8 $env:TEMP\local-catalog.json
```

Lokalny katalog zgadza się z deklaracją `tests/access/database-declaration.ts` (`npm run test:access` jest zielone), więc zgodność katalogu hostowanego z lokalnym oznacza zgodność z deklaracją. Różnica jest znaleziskiem dla autora, nie czymś do dopasowania w deklaracji.

Co oznaczają zmiany w wyniku:

- **Uprawnienia domyślne** inne niż w sekcji 5: nowy obiekt bez `revoke` w migracji nie jest już tak otwarty na produkcji jak lokalnie, więc lokalny test katalogu przestaje być wiernym odpowiednikiem produkcji. Porównaj katalog hostowany z lokalnym po wydaniu, które dodaje obiekt.
- **`pg_graphql` na liście rozszerzeń:** deklaracja funkcji `graphql_public.graphql` jako „rozszerzenie niewłączone” przestaje być prawdziwa, a jej sonda w `npm run test:access` będzie czerwona (§6.6 planu testów, etap 3).
- **Publikacja z tabelami albo bucket:** deklaracja ich nie przewiduje (publikacja `supabase_realtime` jest zadeklarowana jako pusta, buckety jako brak).

## 4. Ustawienia panelu do porównania

Żadne narzędzie tego repozytorium nie czyta ustawień Auth ani API hostowanego projektu: odczytujesz je w panelu Supabase (nazwy sekcji panelu bywają zmieniane) i wpisujesz do zapisu wydania. Kolumna „Odczyt” zostaje „do uzupełnienia przy pierwszym wydaniu”, dopóki nikt jej nie wypełnił.

| Ustawienie                             | Oczekiwana wartość                                                                                                                                             | Odczyt                                                                                   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Auth: `otp_expiry`                     | 86400 (24 godziny; najdłuższy czas, jaki przyjmuje hostowany projekt; 604800 odrzucił)                                                                         | ustawione przez autora 2026-11-27; odczyt panelu: do uzupełnienia przy pierwszym wydaniu |
| Auth: minimalna długość hasła          | 8 (`minimum_password_length` w `supabase/config.toml`; pełną regułę z PRD sprawdza tylko aplikacja)                                                            | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: „Allow new users to sign up”     | wyłączone (rejestracja zamknięta; `enable_signup = false` lokalnie)                                                                                            | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: potwierdzanie e-maili            | zapisać wartość: hostowany projekt domyślnie wymaga potwierdzenia, lokalny `config.toml` ma `enable_confirmations = false`                                     | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: własny SMTP                      | skonfigurowany własny nadawca, limit wysyłek ponad domyślne 30 na godzinę (domyślny nadawca Supabase mailuje tylko do członków zespołu, 2 maile na godzinę)    | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: `site_url`                       | `https://shiftly.mto-astro.workers.dev`                                                                                                                        | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: adresy przekierowań              | `https://shiftly.mto-astro.workers.dev` i `https://shiftly.mto-astro.workers.dev/**`                                                                           | do uzupełnienia przy pierwszym wydaniu                                                   |
| Auth: szablony `invite` i `recovery`   | treść i tytuły z `supabase/templates/invite.html`, `supabase/templates/recovery.html` i `supabase/config.toml` (kod ich nie wdraża: po zmianie wklej ponownie) | do uzupełnienia przy pierwszym wydaniu                                                   |
| API: wystawione schematy               | `public` i `graphql_public` (`[api] schemas` w `supabase/config.toml`)                                                                                         | do uzupełnienia przy pierwszym wydaniu                                                   |
| API: `max_rows`                        | zapisać wartość; lokalnie 1000. Odczyty zasilające werdykt odrzucają odpowiedź krótszą niż licznik, więc niska wartość daje „nie sprawdzono”, nie złe wyniki   | do uzupełnienia przy pierwszym wydaniu (wartość hostowana nieznana)                      |
| API: „Automatically expose new tables” | zapisać wartość; skutek dla nowych obiektów pokazuje zapytanie o `pg_default_acl` z sekcji 3, sam przełącznik trzeba odczytać w panelu                         | do uzupełnienia przy pierwszym wydaniu                                                   |

Sekrety Workera (`SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) sprawdzisz po nazwach: `npx wrangler secret list` (wartości nie są pokazywane).

## 5. Znane różnice: hostowany a lokalny

Odczyt z 2026-12-15, wykonany przez `npx supabase db query --linked --file ...` na zapisanym logowaniu i porównany z lokalnym stosem tym samym zapytaniem, obiekt po obiekcie jednorazowym skryptem, którego nie zachowano. Decyzja autora: nie ma stałego skryptu uruchamiającego katalog na hostowanym projekcie; kontrolą jest ta lista i odczyty z sekcji 3.

- **Stan migracji:** wszystkie 17 migracji zastosowane, najnowsza `20261207120000_save_schedule_removal_token.sql`; `npm run deploy:check` kończy się kodem 0.
- **Postgres:** `server_version_num` 170006 po obu stronach.
- **Katalog dostępu** (`tests/access/catalog.sql`, schematy `public` i `graphql_public`): hostowany i lokalny identyczne. 11 relacji, 17 funkcji, 7 wyzwalaczy, 30 polityk, 1 publikacja (`supabase_realtime`, bez tabel), 0 bucketów. Skoro lokalny katalog zgadza się z `tests/access/database-declaration.ts`, hostowany zgadzał się z deklaracją tego dnia. Katalog nie czyta uprawnień `service_role` na istniejących tabelach, treści funkcji ani ustawień projektu.
- **Uprawnienia domyślne nowych obiektów w `public`** (`pg_default_acl`): właściciele `postgres` i `supabase_admin` dają `anon`, `authenticated` i `service_role` pełne uprawnienia, dokładnie jak lokalnie: tabele `arwdDxtm`, sekwencje `rwU`, funkcje `X`. Hostowany projekt ma więc nadal dawny, szeroki zestaw. Supabase zapowiedział (changelog z 2026-04-28), że nowe projekty dostają od 2026-05-30 uprawnienia „nie wystawiaj”, a istniejące od 2026-10-30; do 2026-12-15 ta zmiana nie dotarła do tego projektu. Skutek: nowy obiekt bez `revoke` w migracji jest na produkcji tak samo otwarty jak lokalnie, więc lokalny test katalogu jest wiernym odpowiednikiem produkcji dla ról `anon` i `authenticated`.
- **Rozszerzenia** jak lokalnie: `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0, `supabase_vault` 0.3.1, `uuid-ossp` 1.1. Nie ma `pg_graphql`, więc deklaracja `graphql_public.graphql` jako „rozszerzenie niewłączone” jest prawdziwa także na produkcji.
- **Publikacje i buckety:** `pg_publication_tables` bez wierszy, tabela `storage.buckets` istnieje, 0 bucketów (jak w deklaracji).
- **Znane z konfiguracji, nie z odczytu:** lokalnie pocztę przechwytuje Mailpit, a produkcja ma własny SMTP; hostowany projekt domyślnie wymaga potwierdzenia e-maili, lokalny nie; `site_url` i adresy przekierowań lokalnie wskazują `http://localhost:4321`; wartość `max_rows` hostowanego projektu jest nieznana.
- **Nieodczytane:** ustawienia z sekcji 4 (Auth i API). Uzupełnij je przy pierwszym wydaniu po tej liście i wpisz datę odczytu.

## 6. Szablon zapisu wydania

Skopiuj do opisu wydania (np. opisu PR) albo do własnych notatek i wypełnij.

```text
Wydanie <data>, commit <skrót commita z master>

Zmiana: <co wydano>
Migracje do zastosowania: brak | <wersje>; `db push` wykonany: tak (<data>) | nie dotyczy
CI na master (przebieg <numer>): ci <ok/nie>, smoke <ok/nie>, access <ok/nie>, e2e <ok/nie>
npm run deploy:check: kod <0/1/2>, wynik: <OK / FAIL / not checked / ostrzeżenie o wersjach tylko na produkcji>, ref projektu zgodny z projektem Workera: <tak / nie>
Wersja Workera (wrangler deployments list --name shiftly): <identyfikator>, <data>
wrangler tail: <liczba żądań>, outcome <ok / inne>, exceededCpu <brak / tak>, cpuTime: mediana <ms>, najwyższa <ms>
Przejście przez zmienioną funkcję: <konto, kroki, wynik>
Odczyty SQL (sekcja 3): bez zmian względem sekcji 5 | różnice: <opis> | nie wykonano
Ustawienia panelu (sekcja 4): sprawdzone <data> | różnice: <opis> | nie sprawdzono
Dane testowe: usunięte | zostają: <co>
Uwagi:
```

## 7. Wycofanie

- `npx wrangler rollback` wraca do wcześniejszej wersji Workera (kod). **Nie cofa schematu ani danych bazy.** Lista wersji z `npx wrangler deployments list --name shiftly` zawiera także zmiany sekretów („Secret Change”), więc wybierz wersję świadomie i zapisz identyfikator tej, do której wracasz.
- Starszy kod na nowym schemacie nie zawsze działa. Co się psuje po cofnięciu i czy potrzebna jest nowa migracja, opisują sekcje „Wycofanie” przy odpowiedniej zmianie w `deploy-plan.md`. Cofnięcie schematu to osobna, nowa migracja, nigdy edycja zastosowanej.
- Po cofnięciu kodu, gdy uruchomisz `npm run deploy:check` z checkoutu starszego kodu, bramka wypisze OSTRZEŻENIE o wersjach tylko na produkcji i zakończy się kodem 0. To jest oczekiwane. To samo ostrzeżenie przy zwykłym wydaniu oznacza zwykle nieaktualny checkout: sprawdź, które z dwóch to jest, zanim wdrożysz.
- Wpisz cofnięcie do zapisu wydania (sekcja 6): do której wersji wróciłeś i dlaczego.

## 8. Ochrona gałęzi `master` (krok autora)

To krok jednorazowy, nie część każdego wydania; **wykonany 2026-12-15** po scaleniu PR #43 i zielonym przebiegu na `master`. Przedtem `master` nie miał ochrony gałęzi ani rulesetów (`gh api repos/mactocz/astro/branches/master/protection` odpowiadało 404 „Branch not protected”, a `gh api repos/mactocz/astro/rulesets` zwracało `[]`), więc żaden job CI nie był wymaganym sprawdzeniem. Stan po ustawieniu (odczyt 2026-12-15): `["access","ci","e2e","smoke"]`, `strict: false`, `enforce_admins: false`, bez wymaganych przeglądów i bez ograniczeń pchania. Zaznaczone kroki poniżej są zapisem wykonania, a ich polecenia zostają do powtórzenia (np. po cofnięciu); odczyt i cofnięcie na końcu zostają niezaznaczone, bo służą do wielokrotnego użycia. Sekcja robi wymaganymi cztery: `ci`, `smoke`, `access` i `e2e`. Zmienia ustawienie repozytorium, więc wykonuje ją **autor**; agent tego nie robi, a po poleceniu tylko odczytuje stan poleceniem odczytu poniżej.

- [x] PR #43 (gałąź `testing-quality-gates`) został scalony do `master` (2026-12-15).
- [x] Przebieg CI na `master` po scaleniu miał cztery zielone joby: `ci`, `smoke`, `access` i `e2e`. Dopiero wtedy ustawiono ochronę, bo nazwy sprawdzeń pochodzą z jobów, które już się wykonały:

  ```powershell
  gh run list --branch master --limit 1
  gh run view <id przebiegu>
  ```

- [x] Ustawiono wymagane sprawdzenia (2026-12-15). `PUT` nadpisuje CAŁĄ regułę ochrony, więc przed powtórzeniem odczytaj bieżącą regułę poleceniem odczytu poniżej, bez filtru `--jq` (pokaże całą regułę), i przenieś to, co od tego czasu dodano w panelu. Polecenie stoi poniżej w kolumnie 0, bo zamykające `'@` here-stringa PowerShella nie może mieć wcięcia:

```powershell
@'
{
  "required_status_checks": { "strict": false, "contexts": ["ci", "smoke", "access", "e2e"] },
  "enforce_admins": false,
  "required_pull_request_reviews": null,
  "restrictions": null
}
'@ | gh api -X PUT repos/mactocz/astro/branches/master/protection --input -
```

Co znaczą pola:

- `strict: false`: gałąź PR nie musi być aktualna względem `master` przed scaleniem.
- `enforce_admins: false`: administrator repozytorium (autor) może nadal scalić albo wypchnąć zmianę przy czerwonym lub brakującym sprawdzeniu (GitHub pokazuje to obejście). To jest obejście dla administratora, które zostaje włączone; zwykłe wypchnięcie commita z dokumentami prosto na `master` też powinno zostać możliwe (tak działa `enforce_admins: false` wg dokumentacji GitHuba; w tym repozytorium nie sprawdzone).
- `required_pull_request_reviews: null` i `restrictions: null`: ochrona nie wymaga przeglądu ani nie ogranicza, kto może pchać na `master`.

- [ ] Odczytaj stan (agent może to zrobić za Ciebie):

  ```powershell
  gh api repos/mactocz/astro/branches/master/protection --jq '.required_status_checks.contexts | sort'
  ```

  Oczekiwany wynik: `["access","ci","e2e","smoke"]`. W ustawieniach repozytorium (Settings, Branches) reguła dla `master` ma cztery wymagane sprawdzenia, a obejście dla administratora jest włączone (pole „Do not allow bypassing the above settings” nie jest zaznaczone; nazwy pól w panelu bywają zmieniane).

- [ ] Cofnięcie, gdyby ochrona przeszkadzała (zdejmuje ochronę gałęzi `master`):

  ```powershell
  gh api -X DELETE repos/mactocz/astro/branches/master/protection
  ```

Ryzyko: wymagane sprawdzenie, które jest czerwone z powodu infrastruktury, blokuje scalenie do czasu ponownego uruchomienia. Znane są dwa takie przypadki: przebieg 49482991296 (job `access`, krok „Start local Supabase”) i przebieg 49534213843 (job `smoke`, ten sam krok, Docker „failed to set up container networking ... endpoint supabase_db”). Oba zrobiły się zielone po ponownym uruchomieniu nieudanego jobu (`gh run rerun <id> --failed`). Czerwony job z powodu testu jest znaleziskiem, a nie powodem do ponawiania (sekcja 1). Administrator może scalić mimo czerwonego sprawdzenia, ale rób to świadomie.

- [x] Stan odczytano i zapisano 2026-12-15: data i stan ochrony są w `context/foundation/test-plan.md` (§5 i §6.6) oraz w pierwszym punkcie sekcji 1 tej listy, w której zdanie, że żaden job nie jest wymaganym sprawdzeniem, zostało poprawione.
