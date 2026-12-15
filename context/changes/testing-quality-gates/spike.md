# Próba na hostowanym projekcie (faza 1)

Zapis wyników próby z `plan.md`, faza 1. Wejście dla fazy 2 (parser bramki migracji) i fazy 5 (lista kontrolna wydania).

**Stan (2026-12-15):** sekcje 1 do 4 wypełnione (tabelę, JSON i sekcję 3 uruchomił autor, sekcję 3 powtórzył agent z tym samym wynikiem). **Hasło do bazy nie jest potrzebne:** `migration list --linked` działa na zapisanym logowaniu `supabase login` (patrz sekcja 3), więc przygotowanie z hasłem poniżej można pominąć. Runner bramki użyje `--output-format json`, bo wyjście bez flagi zależy od tego, kto uruchamia CLI. Sekcje 5 i 6 (katalog i uprawnienia hostowanego projektu) wypełnił agent tego samego dnia przez `db query --linked`: katalog produkcji nie różni się od lokalnego, a uprawnienia domyślne, rozszerzenia, publikacje i buckety są jak lokalnie. Wszystkie sekcje mają wynik; czeka tylko potwierdzenie autora (wiersze 1.2 do 1.4 w `plan.md`).

## Zasady

- Wszystkie polecenia i zapytania poniżej **tylko czytają**. Nic nie zapisuje w hostowanym projekcie, nic go nie wdraża i nie zmienia ustawień.
- Hasło do bazy podajesz **tylko w swoim terminalu**, w zmiennej środowiska tego jednego okna. Nie wpisuj go w rozmowie i nie wklejaj do tego pliku.
- Wyniki możesz wkleić w rozmowie albo bezpośrednio pod „Wynik” w sekcji. Agent usunie wszystko, co wygląda na adres projektu, identyfikator projektu, e-mail, token albo hasło. Wersje migracji i godziny to nie sekret.
- Sekcje 1 do 3 odblokowują fazę 2. Sekcje 5 i 6 są wejściem dla fazy 5 i nie blokują niczego.

## Przygotowanie

Maszyna jest już powiązana z hostowanym projektem (`supabase/.temp`). W osobnym oknie PowerShell, w katalogu repozytorium:

```powershell
$secure = Read-Host "Haslo do bazy hostowanej" -AsSecureString
$env:SUPABASE_DB_PASSWORD = [System.Net.NetworkCredential]::new("", $secure).Password
```

Zmienna żyje tylko w tym oknie. Jeśli CLI poprosi o `supabase login` albo `supabase link`, nie wykonuj ich: zapisz komunikat jako wynik sekcji 1 (to też jest odpowiedź na pytanie próby).

> **Ustalenie z sekcji 3 (2026-12-15):** to przygotowanie okazało się niepotrzebne. `migration list --linked` udało się bez hasła, na zapisanym logowaniu `supabase login`. Wystarczy normalne okno PowerShell w katalogu repozytorium.

## 1. `migration list --linked`, wyjście tekstowe

```powershell
npx supabase migration list --linked
"exit: $LASTEXITCODE"
```

Zapisz: całe wyjście, kod wyjścia, czy CLI o cokolwiek pytało, orientacyjnie ile trwało.

**Wynik** (autor, 2026-12-15, własne okno PowerShell, bez `SUPABASE_DB_PASSWORD`, polecenie z sekcji 3 z wejściem z `NUL`, więc to jednocześnie wariant tekstowy bez terminala; kod wyjścia 0). `stderr` zaczyna się od dwóch wierszy postępu, a `stdout` to tabela markdown z wersjami w odwrotnych apostrofach:

```text
Initialising login role...
Connecting to remote database...

   Local            | Remote           | Time (UTC)
  ------------------|------------------|-----------------------
   `20261020131134` | `20261020131134` | `2026-10-20 13:11:34`
   `20261028085831` | `20261028085831` | `2026-10-28 08:58:31`
   ... (17 wierszy, każdy z obiema stronami: od 20261020131134 do 20261207120000)
   `20261207120000` | `20261207120000` | `2026-12-07 12:00:00`

A new version of Supabase CLI is available: v3.6.0 (currently installed v2.117.0)
exit: 0
```

Wyjście tekstowe zależy od tego, kto uruchamia CLI (człowiek dostaje tabelę, agent bez flagi dostaje JSON, patrz sekcja 2), więc parser bramki go nie używa: runner zawsze poda `--output-format json`.

## 2. To samo z `--output-format json`

```powershell
npx supabase migration list --linked --output-format json
"exit: $LASTEXITCODE"
```

Zapisz: całe wyjście i kod wyjścia. Interesuje nas, czy CLI honoruje flagę dla tego polecenia (JSON), czy zwraca ten sam tekst co w sekcji 1.

**Wynik** (wklejony przez autora 2026-12-15; kod wyjścia nie został podany). Hasła nie podano: `Remove-Item Env:SUPABASE_DB_PASSWORD` w oknie autora zwróciło „Cannot find path 'Env:\SUPABASE_DB_PASSWORD' because it does not exist”, więc zmienna nie była tam ustawiona, a polecenie poszło na zapisanym logowaniu `supabase login`, tak jak u agenta w sekcji 3:

```json
{"migrations":[{"local":"20261020131134","remote":"20261020131134","time":"2026-10-20 13:11:34"},{"local":"20261028085831","remote":"20261028085831","time":"2026-10-28 08:58:31"},{"local":"20261102071038","remote":"20261102071038","time":"2026-11-02 07:10:38"},{"local":"20261106120157","remote":"20261106120157","time":"2026-11-06 12:01:57"},{"local":"20261123100833","remote":"20261123100833","time":"2026-11-23 10:08:33"},{"local":"20261123194030","remote":"20261123194030","time":"2026-11-23 19:40:30"},{"local":"20261124152716","remote":"20261124152716","time":"2026-11-24 15:27:16"},{"local":"20261125120000","remote":"20261125120000","time":"2026-11-25 12:00:00"},{"local":"20261126204500","remote":"20261126204500","time":"2026-11-26 20:45:00"},{"local":"20261127084657","remote":"20261127084657","time":"2026-11-27 08:46:57"},{"local":"20261127130000","remote":"20261127130000","time":"2026-11-27 13:00:00"},{"local":"20261128120000","remote":"20261128120000","time":"2026-11-28 12:00:00"},{"local":"20261129120000","remote":"20261129120000","time":"2026-11-29 12:00:00"},{"local":"20261130120000","remote":"20261130120000","time":"2026-11-30 12:00:00"},{"local":"20261201120000","remote":"20261201120000","time":"2026-12-01 12:00:00"},{"local":"20261202120000","remote":"20261202120000","time":"2026-12-02 12:00:00"},{"local":"20261207120000","remote":"20261207120000","time":"2026-12-07 12:00:00"}],"message":"Migrations listed"}
```

**Wnioski z tego wyniku (agent):** `--output-format json` jest honorowane przez `migration list --linked`; kształt to `{ "migrations": [{ "local", "remote", "time" }], "message" }`, jeden wiersz na wersję, z obiema stronami w jednym wierszu (17 wierszy, tyle ile plików w `supabase/migrations/`). Wyjście hostowane nie ma pola `target` (ma je wyjście z `--local`, patrz niżej).

**Uzupełnienie lokalne (agent, 2026-12-15, `migration list --local` na lokalnej bazie z tymczasowym katalogiem roboczym: jeden plik migracji dodany, jeden usunięty; produkcji nie dotykano):**

- Wiersz tylko lokalny: `{"local":"20261215000000","remote":"","time":"2026-12-15 00:00:00"}`. Wiersz tylko zdalny: `{"local":"","remote":"20261202120000","time":"2026-12-02 12:00:00"}`. Brakująca strona to pusty napis, nie `null` i nie brak pola.
- Pod agentem polecenie bez żadnych flag też zwraca JSON (wykrycie agenta); w terminalu człowieka bez flagi jest tabela tekstowa (potwierdzone w sekcji 1, wynik autora). Runner bramki powinien więc zawsze podawać `--output-format json`, żeby kształt nie zależał od tego, kto go uruchamia.
- Błąd konfiguracji CLI wychodzi jako JSON `{"_tag":"Error","error":{"code":"DbConfigLoadError","message":"..."}}` z kodem wyjścia 1 (brakujący plik szablonu w `supabase/templates/`). Runner powinien traktować kod inny niż 0, `_tag` równe `Error` i brak tablicy `migrations` jako „nie sprawdzono”.

## 3. Bez hasła i bez terminala

Najpierw usuń hasło ze środowiska tego okna, potem uruchom polecenie z wejściem z `NUL` (żadnego pytania w terminalu):

```powershell
Remove-Item Env:SUPABASE_DB_PASSWORD -ErrorAction SilentlyContinue
cmd /c "npx supabase migration list --linked < NUL"
"exit: $LASTEXITCODE"
```

Zapisz: komunikat i kod wyjścia. Interesuje nas, czy CLI kończy się błędem z nazwą brakującej zmiennej, czy próbuje pytać, czy wisi (przerwij `Ctrl+C` po 60 s i zapisz to).

**Wynik (uruchomił agent w swojej powłoce 2026-12-15, na prośbę autora; `SUPABASE_DB_PASSWORD` nie było ustawione, wejście z `NUL`): polecenie się udało, nie wymaga hasła do bazy.**

```text
Initialising login role...
Connecting to remote database...
{"migrations":[ ...17 wierszy, identycznych jak w sekcji 2... ],"message":"Migrations listed"}
exit: 0   (3,4 s)
```

Dwa pierwsze wiersze to `stderr`, trzeci to `stdout`. Wyjście `stdout` jest takie samo jak w sekcji 2 (17 wierszy, bez pola `target`). CLI nie pytało o nic i nie zawiesiło się.

**To samo u autora** (własne okno PowerShell, tego samego dnia, polecenie dokładnie z tej sekcji): kod wyjścia 0, bez hasła, bez pytania; wyjście to tabela tekstowa (patrz sekcja 1), bo człowiek bez flagi `--output-format` dostaje tabelę. Wynik agenta i autora zgadzają się co do treści (17 wierszy, obie strony wypełnione) i co do kodu wyjścia.

**Wniosek:** poświadczeniem nie jest hasło do bazy, tylko zapisane na maszynie logowanie `supabase login` (token dostępu; CLI może go też wziąć ze zmiennej `SUPABASE_ACCESS_TOKEN`). Komunikat „Initialising login role” i nazwa błędu poniżej (`LegacyDbConfigLoginRoleStatusError`) wskazują, że CLI prosi platformę o krótkotrwałą rolę logowania do bazy; dla danych i schematu polecenie jest tylko odczytem, ale samo połączenie nie jest zwykłym odczytem. Opisu działania CLI w dokumentacji tu nie sprawdzano.

**Błąd przy nieważnym logowaniu** (agent, ten sam dzień, `SUPABASE_ACCESS_TOKEN` ustawiony na wyraźnie fałszywą wartość tylko w tym jednym poleceniu, z `--output-format json`): kod wyjścia 1, 2,5 s, `stderr`: `Initialising login role...`, `stdout`:

```text
{"_tag":"Error","error":{"code":"LegacyDbConfigLoginRoleStatusError","message":"unexpected login role status 401: {\"message\":\"Invalid access token\"}"}}
```

Dla bramki oznacza to: brak ważnego logowania daje kod wyjścia 1 i JSON z `_tag: "Error"`, więc „nie sprawdzono” rozpoznajemy po kodzie wyjścia, po `_tag` albo po braku tablicy `migrations`, nie po zmiennej środowiska.

## 4. Stan migracji `20261207120000` na produkcji

Odczytaj z sekcji 1: czy wiersz `20261207120000` ma wypełnioną kolumnę zdalną (Remote). Wpisz „jest” albo „brak”. Jeśli „brak”, decyzja o `npx supabase db push` należy do Ciebie i jest poza planem tej zmiany.

**Wynik: jest.** W wyniku sekcji 2 wiersz `20261207120000` ma obie strony (`"remote":"20261207120000"`), a wszystkie 17 wersji lokalnych ma odpowiednik zdalny, więc `deploy:check` przeszedłby dziś z kodem 0 (stan z 2026-12-15, odczyt autora).

## 5. Katalog dostępu: hostowany a lokalny

Cel: zobaczyć, czym katalog produkcji różni się od lokalnego (lokalny zgadza się z deklaracją w `tests/access/database-declaration.ts`, bo test `npm run test:access` jest zielony). Zapytanie jest to samo, `tests/access/catalog.sql`: pojedynczy `select` po katalogach systemowych.

**5a. Wersja Postgresa hostowanego** (Dashboard, SQL Editor). Zapytanie katalogu używa uprawnienia `MAINTAIN`, które istnieje od Postgresa 17, więc najpierw to:

```sql
select current_setting('server_version_num')::int as server_version_num;
```

Oczekiwane: `170000` lub więcej. Przy mniejszej wartości nie uruchamiaj 5b, tylko zapisz wynik.

> **Jak to wykonano (2026-12-15):** sekcje 5 i 6 uruchomił agent na prośbę autora przez `npx supabase db query --linked --file <plik>` (Management API, to samo zapisane logowanie co w sekcji 3), a nie ręcznie w SQL Editor. Każdy plik to pojedynczy `select`; przed wysłaniem sprawdzono, że nie ma w nich poleceń zapisujących. Katalog hostowany zapisano w katalogu tymczasowym zadania, poza repozytorium. Skutek uboczny dla planu: `db query --linked --file` przyjmuje `tests/access/catalog.sql` na hostowanym projekcie z Postgresem 17, więc stały skrypt porównujący katalog produkcji z deklaracją jest technicznie wykonalny. Decyzja autora (lista kontrolna plus jeden odczyt, bez stałego skryptu) pozostaje bez zmian.

**Wynik 5a (hostowany):** `server_version_num` = `170006` (lokalnie też `170006`).

**5b. Katalog hostowany.** W SQL Editor wklej całą treść pliku `tests/access/catalog.sql`, uruchom i zapisz wynik (jedna komórka `catalog` w jednym wierszu) jako JSON w pliku `$env:TEMP\hosted-catalog.json` (UTF-8). Plik zostaje poza repozytorium i poza rozmową; do `spike.md` trafia tylko podsumowanie różnic.

**5c.** Lokalny odpowiednik agent odczytuje sam z lokalnego stosu tym samym plikiem zapytania.

**5d. Różnice** (agent, 2026-12-15, porównanie obu dokumentów jednorazowym skryptem spoza repozytorium, który zestawia każdą relację, funkcję, wyzwalacz, politykę, publikację i bucket po nazwie i porównuje całą zawartość, także grantów na poziomie kolumn i treści polityk):

```text
== relations: hosted 11, local 11
== functions: hosted 17, local 17
== triggers: hosted 7, local 7
== policies: hosted 30, local 30
== publications: hosted 1, local 1
== buckets: hosted 0, local 0
serverVersion: 170006 po obu stronach; schemas: ["graphql_public","public"] po obu stronach
No differences.
```

**Wniosek:** w schematach wystawionych przez API (`public`, `graphql_public`) katalog hostowanego projektu jest identyczny z lokalnym, a lokalny zgadza się z deklaracją `tests/access/database-declaration.ts` (test `npm run test:access` jest zielony). Granty, polityki, `security_invoker`, `security definer`, `EXECUTE` funkcji, wyzwalacze i publikacje produkcji są więc takie, jak zadeklarowano, na dzień 2026-12-15. Jedyna publikacja to `supabase_realtime` bez tabel (`allTables=false`). Zakres porównania to wyłącznie te dwa schematy; role `service_role` i `authenticated` poza uprawnieniami z `catalog.sql`, treść funkcji i ustawienia projektu nie są w nim zawarte.

## 6. Domyślne uprawnienia, rozszerzenia, publikacje, buckety

Każde zapytanie uruchom osobno w SQL Editor hostowanego projektu i wklej wynik. To czyste `select`.

**6a. Domyślne uprawnienia nowych obiektów w `public`** (co dostają `anon`, `authenticated` i `service_role` po utworzeniu tabeli, sekwencji lub funkcji; Supabase zmieniał ten domyślny zestaw w 2026):

```sql
select defaclrole::regrole::text as owner,
       defaclobjtype as object_type,
       defaclacl::text as acl
from pg_default_acl
where defaclnamespace = 'public'::regnamespace
order by 1, 2;
```

**6b. Rozszerzenia** (czy jest `pg_graphql`):

```sql
select extname, extversion from pg_extension order by extname;
```

**6c. Publikacje:**

```sql
select pubname, schemaname, tablename from pg_publication_tables order by 1, 2, 3;
```

**6d. Czy istnieje tabela bucketów:**

```sql
select to_regclass('storage.buckets') is not null as storage_buckets_exists;
```

**6e. Buckety** (tylko jeśli 6d zwróciło `true`):

```sql
select id, public from storage.buckets order by id;
```

**Wynik 6a (hostowany):** w `public` właściciel `postgres` i właściciel `supabase_admin` dają `anon`, `authenticated` i `service_role` te same uprawnienia domyślne co lokalnie: tabele `arwdDxtm`, sekwencje `rwU`, funkcje `X`. Hostowany projekt ma więc nadal **dawny, szeroki zestaw uprawnień domyślnych**: zmiana Supabase na „nie wystawiaj nowych tabel” nie obejmuje tego projektu (stan z 2026-12-15). Skutek: nowy obiekt bez `revoke` w migracji byłby na produkcji tak samo otwarty jak lokalnie, więc lokalny test katalogu jest dla ról `anon` i `authenticated` wiarygodnym odpowiednikiem produkcji. Uwaga: `pg_default_acl` opisuje, co dostają **nowe** obiekty; uprawnień `service_role` na już istniejących tabelach katalog nie czyta, więc ich nie potwierdzono.

```text
owner=postgres        S rwU/...  f X/...  r arwdDxtm/...   (anon, authenticated, service_role, postgres)
owner=supabase_admin  S rwU/...  f X/...  r arwdDxtm/...   (anon, authenticated, service_role, postgres)
```

**Wynik 6b (hostowany):** `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0, `supabase_vault` 0.3.1, `uuid-ossp` 1.1: dokładnie jak lokalnie. **Nie ma `pg_graphql`**, więc deklaracja funkcji `graphql_public.graphql` jako „rozszerzenie niewłączone” jest prawdziwa także na produkcji.

**Wynik 6c (hostowany):** `pg_publication_tables` nie zwraca żadnego wiersza (jak lokalnie); publikacja `supabase_realtime` istnieje, ale bez tabel (patrz 5d).

**Wynik 6d i 6e (hostowany):** tabela `storage.buckets` istnieje (`true`), a zapytanie o buckety zwraca 0 wierszy: **brak bucketów**, zgodnie z deklaracją.

**Lokalnie dla porównania (2026-12-15, `supabase db query --local`):** w `public` obaj właściciele (`postgres` i `supabase_admin`) dają `anon`, `authenticated` i `service_role` pełne uprawnienia do tabel (`arwdDxtm`), sekwencji (`rwU`) i funkcji (`X`); rozszerzenia: `pg_stat_statements`, `pgcrypto`, `plpgsql`, `supabase_vault`, `uuid-ossp` (bez `pg_graphql`); wersja serwera `170006`; tabela `storage.buckets` istnieje lokalnie.
