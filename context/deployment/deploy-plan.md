---
project: Shiftly
status: approved
approved_at: 2026-10-13
platform: Cloudflare Workers (static assets)
worker_name: shiftly
inputs:
  - context/foundation/infrastructure.md
  - context/foundation/tech-stack.md
executed: 2026-10-14
url: https://shiftly.mto-astro.workers.dev
---

# Plan pierwszego wdrożenia

> **Nowe wydania** idą według `context/deployment/release-checklist.md` (kolejność, bramka migracji `npm run deploy:check` w `npm run deploy`, odczyty tylko do odczytu po wdrożeniu i zapis wyniku). Ten plik zostaje jako historia wdrożeń od pierwszego do S-15 i ich kroków jednorazowych; polecenia „`npm run build`, potem `npx wrangler deploy`” poniżej to stan z czasu tamtych wydań.

## Cel

Shiftly (Astro 7 SSR + React 19 + Supabase auth) dostępny pod publicznym adresem `workers.dev`, z działającym
logowaniem, udokumentowanym wycofaniem i logami. Platforma i jej ryzyka: `context/foundation/infrastructure.md`.

Decyzje: nazwa Workera `shiftly`; hostowany projekt Supabase (URL + klucz anon) już istnieje.

## Stan wyjściowy (odczyt, 2026-10-13)

- Zainstalowane: Astro 7.3.2, `@astrojs/cloudflare` 14.3.1, wrangler 4.131.1.
- Adapter przy buildzie generuje `dist/server/wrangler.json` z `kv_namespaces: [{binding: SESSION}]` (bez `id`,
  więc wrangler auto-provisionuje) i `images: {binding: IMAGES}`; `.wrangler/deploy/config.json` wskazuje ten plik.
- Nazwa Workera jest zapisana w wygenerowanym `dist/server/wrangler.json`, więc po zmianie `name` w `wrangler.jsonc`
  **trzeba przebudować** (`npm run build`), inaczej deploy utworzy Workera o starej nazwie.
- `supabase/migrations/` jest puste: brak tabel do zabezpieczenia i brak schematu do cofania.
- `signUp` nie ustawia `emailRedirectTo`, a aplikacja nie ma trasy `/auth/callback`: link z maila idzie na Site URL
  z Supabase, a po potwierdzeniu użytkownik ląduje na `/` i loguje się hasłem.

## Kroki

Legenda: **[A]** agent w worktree (gałąź, commit, push; scala użytkownik), **[U]** użytkownik w terminalu
z głównego katalogu repozytorium.

1. **[A]** Gałąź `chore/deploy-shiftly`: `wrangler.jsonc` `"name": "shiftly"` oraz ten plik. **[U]** scalenie
   `git merge --ff-only chore/deploy-shiftly` w main i push `master`.
2. **[U]** Preflight (po scaleniu):
   - `npx wrangler whoami`; gdy wygasło, `npx wrangler login`.
   - `npm run build`.
   - `npx wrangler deploy --dry-run`: oczekiwane `name: shiftly` oraz bindingi `SESSION`, `IMAGES`, `ASSETS`.
3. **[U]** Pierwsze wdrożenie interaktywnie: `npx wrangler deploy`. Możliwe pytania: rejestracja subdomeny
   `workers.dev`, zgoda na utworzenie namespace KV dla `SESSION`. Zapisać adres
   `https://shiftly.<subdomena>.workers.dev`. Oczekiwane: baner o braku konfiguracji Supabase (jeszcze bez sekretów).
   - Awaryjnie, gdyby `IMAGES` zgłosił błąd na planie Free: `imagesBindingName: false` w `cloudflare()`.
4. **[U]** Sekrety (wartości wpisuje użytkownik, nie trafiają do czatu ani repozytorium):
   - `npx wrangler secret put SUPABASE_URL` i `npx wrangler secret put SUPABASE_KEY`.
   - `SUPABASE_KEY` to klucz anon / publishable, nigdy `service_role`.
   - Od S-10 trzeci sekret: `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY` (klucz service-role, tylko dla trasy zaproszenia;
     kolejność i bramka SMTP w sekcji "Zaproszenia pracowników (S-10)" na końcu pliku).
   - Nie używać `secret bulk .dev.vars`: plik zawiera wartości lokalnego Supabase, od S-10 także jego klucz service-role.
5. **[U]** Supabase, Authentication, URL Configuration: Site URL = adres Workera; Redirect URLs: ten adres i
   `<adres>/**`. Hostowany projekt domyślnie wymaga potwierdzenia e-mail (lokalny `config.toml` ma
   `enable_confirmations = false`), więc do testu użyć własnego adresu.
6. **[A + U]** Weryfikacja na adresie produkcyjnym:
   - `/` zwraca 200 bez banera konfiguracji, `/dashboard` zwraca 302 na `/auth/signin`.
   - Rejestracja własnym adresem, potwierdzenie z maila, logowanie, `/dashboard` 200, wylogowanie.
   - `npx wrangler tail --format pretty` podczas ok. 15 żądań: wynik `ok`, brak `exceededCpu`.
   - `npx wrangler kv namespace list` i `npx wrangler deployments list` (zapis ID wersji).
   - **Nie uruchamiać `npm run smoke` na produkcji:** rejestruje konta `@example.com` (odbicia maili szkodzą
     reputacji nadawcy i zjadają limit), a krok logowania padnie na niepotwierdzonym koncie.
7. **[A]** Zapis wyniku: sekcja `## Result` w tym pliku (adres, ID wersji, nazwy sekretów bez wartości, wyniki
   kontroli, data) oraz aktualizacja pozycji "do zweryfikowania" w Operational Story w `infrastructure.md`.

## Wycofanie

Pierwsze wdrożenie nie ma poprzedniej wersji, więc `wrangler rollback` nie ma do czego wrócić. Cofnięcie to
`npx wrangler delete shiftly` (destrukcyjne, tylko na polecenie użytkownika); namespace KV zostaje i trzeba go
usunąć osobno. Od drugiego wdrożenia: `npx wrangler rollback` (cofa kod, nie dane).

## Poza zakresem

- Automatyczne wdrożenie po scaleniu: Workers Builds albo job GitHub Actions z `CLOUDFLARE_API_TOKEN` i
  `CLOUDFLARE_ACCOUNT_ID` (`ci.yml` nie ma kroku wdrożenia). Decyzja po udanym ręcznym wdrożeniu.
- Plan Workers Paid ($5/mies.) przed pilotażem oraz pomiar generowania grafiku dla 25 do 30 osób.
- Własny SMTP w Supabase (zaproszenia FR-001, FR-006); od S-10 jest bramką wdrożenia zaproszeń, zob. "Zaproszenia
  pracowników (S-10)" na końcu pliku.
- `site` w `astro.config.mjs` (integracja sitemap) i własna domena.
- Migracje i RLS: dopiero z pierwszą tabelą.

## Kryteria ukończenia

- `wrangler deploy --dry-run` bez błędów, nazwa `shiftly`, trzy bindingi.
- `/` 200 bez banera; `/dashboard` 302 `/auth/signin`; pełny cykl rejestracji i logowania na własnym adresie.
- `wrangler tail`: brak `exceededCpu` i błędów 5xx w serii żądań.
- Żaden sekret nie trafił do repozytorium, czatu ani logów.

## Result

Wykonano 2026-10-14. Adres produkcyjny: `https://shiftly.mto-astro.workers.dev`.

### Wersje (`wrangler deployments list --name shiftly`)

| Czas (UTC) | Źródło | Wersja |
|---|---|---|
| 05:19:40 | Upload (pierwsze wdrożenie, bez sekretów) | `e6165383` |
| 05:35:18 | Secret Change | `8722280a` |
| 05:35:32 | Secret Change (aktywna, 100%) | `724bac53` |

### Sekrety i zasoby

- Sekrety (tylko nazwy): `SUPABASE_URL`, `SUPABASE_KEY` (`wrangler secret list`).
- Namespace KV `shiftly-session` utworzony automatycznie przy pierwszym `wrangler deploy` (binding `SESSION`).
- Bindingi widoczne w dry-run i przy wdrożeniu: `env.SESSION` (KV), `env.IMAGES` (Images), `env.ASSETS`.
- Paczka: 2067 KiB, po kompresji 456 KiB (28 modułów).

### Kontrole

| Kontrola | Wynik |
|---|---|
| `wrangler deploy --dry-run` | bez błędów; **nie wypisuje nazwy Workera**, nazwę potwierdza `dist/server/wrangler.json` (`shiftly`) |
| `GET /` przed sekretami | 200, baner o braku konfiguracji Supabase (zgodnie z oczekiwaniem) |
| `GET /` po sekretach | 200, bez banera |
| `GET /dashboard` (anonim) | 302 na `/auth/signin` |
| `GET /auth/signin`, `/auth/signup` | 200 |
| Nieistniejąca ścieżka | 404 |
| Rejestracja, logowanie | wykonane przez użytkownika na adresie produkcyjnym (zgłoszone, nie weryfikowane przez agenta) |
| `wrangler tail` (15 żądań GET, wersja `724bac53`) | `outcome: ok` 15/15, 0 wyjątków |

### Czas CPU z `wrangler tail`

Próba 15 żądań: średnio 6,3 ms; wartości 1, 1, 1, 1, 2, 2, 2, 2, 2, 4, 4, 5, **17, 23, 28** ms.
Trzy wartości powyżej 10 ms to pierwsze renderowania stron `/auth/signin` i `/auth/signup` w nowym izolacie
(drugie wejście na tę samą stronę: 4 do 5 ms). Wszystkie zakończyły się `ok`.

Plan konta (Free czy Paid) nie został ustalony. Jeśli to Free, wartości 17 do 28 ms przekraczają nominalny limit
10 ms CPU, a mimo to nie dały błędu, więc ryzyko z `infrastructure.md` jest **niepotwierdzone i niewykluczone**.
Do sprawdzenia w dashboardzie (Workers & Pages, Plans) i do powtórzenia pomiaru dla strony z grafikiem.

### Decyzja o planie konta (2026-10-16)

Użytkownik zdecydował: konto zostaje na planie **Workers Free**; Paid nie jest wymagany do dalszych prac.
Obowiązują więc limity Free (10 ms CPU na żądanie, 100 000 żądań na dobę; odczyt ze strony limitów 2026-10-13).
Pomiar z 2026-10-14 (17 do 28 ms, wynik `ok`) nie wywołał błędu, ale to próba 15 żądań, a nie gwarancja.

Proponowany wyzwalacz powrotu do Paid: pierwszy wynik inny niż `ok` w `wrangler tail` (np. `exceededCpu`) albo błąd
1102 w odpowiedzi. Pomiar powtórzyć po dodaniu pierwszej strony z grafikiem lub walidatora reguł.

### Czas CPU strony obsadzania po S-05 (2026-11-26)

Na produkcję wdrożono `master` (`80ff402`: poprawki przeglądu S-03, S-05 i S-06) po `npx supabase db push` migracji
`20261125120000_schedule_summaries.sql`. Strona `/schedules/<id>/assign` renderuje wyspę po stronie serwera
(`client:load`), więc reguły z `rules.ts` i sumy godzin liczą się w Workerze przy każdym załadowaniu strony.

Pomiar z panelu Cloudflare (Workers & Pages, `shiftly`, Metrics): mediana (p50) czasu CPU **4,8 ms**. Nie zmierzono
p99 ani pierwszego żądania w nowym izolacie (na stronach logowania było tam 17 do 28 ms przy wyniku `ok`), a rozmiar
grafiku użytego w pomiarze nie został zapisany.

Decyzja: mediana mieści się w limicie Workers Free (10 ms) z zapasem, więc architektura zostaje bez zmian. Wyzwalacz
powrotu do Paid jak wyżej (pierwszy wynik inny niż `ok`, np. `exceededCpu`, albo błąd 1102). Pomiar p99 powtórzyć przy
S-09 (generator), który doda obliczenia na tej samej ścieżce; jeśli wartości zbliżą się do 10 ms, przenieść
obliczenia reguł z renderu serwerowego (`client:only`) osobną zmianą.

### Czas CPU strony obsadzania po S-07 (2026-11-27)

Na produkcję wdrożono `master` (`14437e7`: S-07, czyli nieobecności w regułach i w normie, razem z poprawkami przeglądu
S-05 z PR #14) po `npx supabase db push` migracji `20261126204500_absences.sql` (stan potwierdził użytkownik; agent nie
sprawdza produkcji, a `npm run smoke` na niej nie wolno uruchamiać). Do renderu strony `/schedules/<id>/assign` doszły
wczytanie nieobecności grafiku, znaczniki w komórkach oraz nieobecności w regułach i w sumach godzin.

Po wdrożeniu autor potwierdził (2026-11-27), że `/absences` oraz znaczniki nieobecności w komórkach strony obsadzania działają na produkcji.

Pomiar z panelu Cloudflare (Workers & Pages, `shiftly`, Metrics): mediana (p50) czasu CPU **5,41 ms** (wartość podana
przez użytkownika), po S-05 było **4,8 ms**, czyli o około 0,6 ms więcej (około 13%). Nie zmierzono p99 ani pierwszego
żądania w nowym izolacie, a rozmiar grafiku i to, czy użyty grafik miał nieobecności, nie zostały zapisane. Mediana z
panelu dotyczy żądań Workera, a nie wyłącznie tej strony.

Decyzja: mediana mieści się w limicie Workers Free (10 ms) z zapasem około 4,6 ms, więc architektura zostaje bez zmian;
wyzwalacz powrotu do Paid jak wyżej (pierwszy wynik inny niż `ok`, np. `exceededCpu`, albo błąd 1102). Ryzyko dla S-08 i
S-09: każda z tych zmian dokłada obliczenia na tej samej ścieżce (S-08 przelicza reguły na serwerze przy zatwierdzaniu i
renderuje stronę zatwierdzonego grafiku, S-09 dokłada generator), a p99 i zimny izolat nie były nigdy zmierzone. Przy S-08
zmierzyć p99 trasy zatwierdzania i strony obsadzania; jeśli wartości zbliżą się do 10 ms, przenieść obliczenia reguł z
renderu serwerowego (`client:only`) osobną zmianą.

### Czas CPU po S-08 (2026-11-27)

Na produkcję wdrożono `master` (`bca10f0`: S-08 razem z poprawkami przeglądów S-10 z PR #18 i S-08 z PR #19) po
`npx supabase db push` migracji `20261127084657_schedule_approval.sql` i `20261127130000_employee_account_email_lock.sql`.
Autor potwierdził (2026-11-27), że zatwierdzenie grafiku testowego i tryb tylko do odczytu działają na produkcji, a
zatwierdzenie z nieaktualnej karty jest odrzucane.

Pomiar z panelu Cloudflare: czas CPU **7,7 ms** (wartość podana przez autora). Nie zapisano, który to percentyl, czy
dotyczy trasy zatwierdzania, strony obsadzania czy wszystkich żądań Workera, ani rozmiaru grafiku. Po S-05 mediana
wynosiła 4,8 ms, po S-07 5,41 ms.

Uzupełnienie po przeglądzie fazy 6 (wartości podane przez autora): **p50 7,19 ms**, **p99 41,55 ms**. Dotyczą żądań
Workera, nie wyłącznie trasy zatwierdzania ani strony obsadzania; nie zapisano rozmiaru grafiku, liczby żądań w oknie
pomiaru ani pierwszego żądania w nowym izolacie, i nie sprawdzono, czy były żądania z wynikiem `exceededCpu`.

**p99 przekracza limit 10 ms planu Workers Free ponad czterokrotnie**; mediana mieści się w nim.

Decyzja (potwierdzona przez autora 2026-11-27): architektura zostaje na planie Workers Free; przed S-09 (generator)
zmierzyć p50 i p99 i rozstrzygnąć, czy obliczenia reguł przenieść z renderu serwerowego (`client:only`) osobną zmianą.
Wyzwalacz powrotu do Paid jak wyżej (pierwszy wynik inny niż `ok`, np. `exceededCpu`, albo błąd 1102).

### Czas CPU po S-09, generator grafików (2026-11-28)

Autor scalił PR #20 (`041d4cc` w `master`), wdrożył na produkcję (bez migracji) i potwierdził, że na grafiku testowym
„Wygeneruj” i „Usuń wygenerowane” działają.

Pomiar z panelu Cloudflare (wartości podane przez autora), grafik z 10 osobami: **p50 9,13 ms**, **p99 36,9 ms**. Nie
zapisano ich osobno dla trasy `generated` i strony obsadzania ani liczby wymaganych obsad i żądań w oknie pomiaru, a
liczby wyników `exceededCpu` **nie sprawdzono**. Po S-08 było p50 7,19 ms i p99 41,55 ms.

**Mediana zbliżyła się do limitu 10 ms planu Workers Free, a p99 przekracza go ponad trzykrotnie.** Sam generator liczy
się w przeglądarce, więc nie obciąża czasu CPU Workera.

Decyzja autora (2026-11-28): zostajemy na planie Workers Free bez zmian w architekturze; przeniesienia renderu strony
obsadzania do przeglądarki (`client:only`) nie planujemy, dopóki nie pojawi się wynik inny niż `ok` (np.
`exceededCpu`) albo błąd 1102. Ten wyzwalacz działa tylko wtedy, gdy ktoś zagląda do metryk Workera.

### Ustalenia poza planem

- **Istnieje starszy Worker `10x-astro-starter`** (wdrożony 2026-09-01, 5 wersji, w tym 2 zmiany sekretów),
  odpowiada 200 pod `https://10x-astro-starter.mto-astro.workers.dev/`, z własnym KV `10x-astro-starter-session`.
  To pozostałość sprzed tego wdrożenia, publiczna i z włączonymi sekretami. Decyzja użytkownika (zostawić czy usunąć:
  `npx wrangler delete 10x-astro-starter`, osobno namespace KV) jeszcze niepodjęta; stan na 2026-10-16: nadal odpowiada 200.
- Subdomena `mto-astro.workers.dev` istniała już na koncie, więc rejestracja subdomeny nie była potrzebna.
- Tytuł strony nadal brzmi "10x Astro Starter"; `/sitemap-index.xml` zwraca 404 (brak `site` w konfiguracji).
- **Formatowanie `wrangler.jsonc`:** `wrangler deploy` przepisuje ten plik w katalogu roboczym (tabulatory, bez końcowego
  newline) bez zmiany treści; zmianę formatowania należy odrzucić (`git restore wrangler.jsonc`), nie commitować.

### Wycofanie

Są trzy wersje, więc `npx wrangler rollback` ma cel (np. `e6165383`, wersja bez sekretów). Nie ćwiczone.

## Zaproszenia pracowników (S-10)

Dodatek po pierwszym wdrożeniu: kroki wdrożenia kodu zaproszeń (S-10) na produkcję, w tej kolejności. Kod wdrożony bez
migracji albo bez sekretu nie psuje reszty aplikacji (trasa zaproszenia odpowiada 503 `not_configured`), ale bez własnego
nadawcy SMTP (krok 4) zaproszenia nie dojdą do pracowników. Legenda jak wyżej: **[U]** użytkownik w terminalu z głównego
katalogu repozytorium, z dostępem do hostowanego projektu Supabase i do konta Cloudflare.

### Checklista

1. **[U]** Migracja: `npx supabase db push` (dwie migracje S-10). Dodaje `employees.user_id`, `invited_at` i `activated_at`,
   politykę "własny wiersz" pracownika, granty kolumnowe i funkcję `mark_account_active`. Jest addytywna (kolumny nullable), a kod S-01 zapisuje tylko pięć dozwolonych kolumn, więc starsza
   wersja kodu działa też na nowym schemacie (`npx wrangler rollback` cofa kod, nie schemat).
2. **[U]** Sekret Workera: `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`. Wartość to klucz `service_role` hostowanego
   projektu (dashboard Supabase, Settings, API); wpisuje użytkownik, nie trafia do czatu, repozytorium ani logów. Używa go
   wyłącznie `src/lib/supabase-admin.ts` w trasie `src/pages/api/employees/[id]/invite.ts`.
3. **[U]** Ustawienia Auth hostowanego projektu: `otp_expiry` 86400 (link ważny 24 godziny), minimalna długość hasła 8,
   `site_url` i adresy przekierowań ustawione na adres Workera (`https://shiftly.mto-astro.workers.dev` i
   `https://shiftly.mto-astro.workers.dev/**`), szablony maili `invite` i `recovery` z `supabase/templates/` wraz z tytułami
   z `supabase/config.toml`.
   - Sposób: `npx supabase config push`, ale dopiero po sprawdzeniu, że pokazana różnica obejmuje `otp_expiry`, szablony i
     `minimum_password_length`; w przeciwnym razie ustawić te wartości przez Management API (endpoint konfiguracji Auth
     projektu, nazwy pól według jego dokumentacji).
   - Uwaga: lokalny `config.toml` ma `site_url` i adresy przekierowań na `http://localhost:4321`, a `config push` stosuje
     wartości z pliku, więc różnicę trzeba przejrzeć przed zatwierdzeniem, żeby nie nadpisać adresów produkcji.
   - Hostowany projekt nie przyjął 604800 (7 dni); autor ustawił 86400 (2026-11-27) i wymaganie w PRD zmieniono na
     24 godziny. Po zmianie szablonów w repozytorium trzeba je ponownie wkleić w dashboardzie, bo kod ich nie wdraża.
4. **Bramka (przed wdrożeniem kodu S-10 na produkcję):** własny nadawca SMTP skonfigurowany w Supabase: dostawca, domena
   nadawcy i limit wysyłek podniesiony ponad domyślne 30 na godzinę (tyle Supabase ustawia po podłączeniu własnego SMTP).
   Domyślny SMTP Supabase wysyła wyłącznie do członków zespołu organizacji i ma limit 2 maile na godzinę, więc bez własnego
   nadawcy zaproszenia nie dojdą do pracowników (ryzyko "Zaproszenia e-mail nie docierają" z `infrastructure.md`). Wybór
   dostawcy i domeny nie jest częścią S-10; do czasu tego kroku nie wdrażać kodu S-10 ani wycinków, które na nim polegają
   (S-11 i dalsze).
5. **[U]** `npm run build`, potem `npx wrangler deploy`.
6. **[U]** Test zaproszenia na prawdziwym adresie: zaprosić z listy pracowników pracownika z adresem, do którego użytkownik
   ma dostęp, odebrać mail, otworzyć link z `/auth/set-password`, ustawić hasło i zalogować się (od S-11 pracownik
   trafia po jednym i drugim na `/my-schedule`; wcześniej wchodził na `/dashboard`);
   ponowne zaproszenie przed ustawieniem hasła wysyła nowy link, a pierwszy przestaje działać. Podczas zaproszenia
   `npx wrangler tail --format pretty`: wynik `ok`, brak `exceededCpu` (czas oczekiwania na Auth i bazę nie liczy się do
   limitu CPU; wyzwalacz powrotu do planu Paid jak w "Decyzja o planie konta"). **Nie uruchamiać `npm run smoke` na
   produkcji:** skrypt odmawia hosta innego niż lokalny, a poza tym tworzy konta `@example.com` i używa klucza service-role.

### Po przeglądzie implementacji (2026-11-27)

- Migracja `20261127130000_employee_account_email_lock.sql` (trigger blokujący zmianę e-maila pracownika z kontem):
  `npx supabase db push`, najlepiej przed wdrożeniem kodu. Jest addytywna, a starsza wersja kodu działa z nią bez zmian.
- **Konto-sierota.** Gdy zaproszenie przerwie się w połowie, w Auth może zostać konto bez powiązania, a po jego
  potwierdzeniu każde zaproszenie odpowiada 409 `account_exists`. Naprawa ręczna: dashboard Supabase, Authentication,
  Users, usunąć konto (jego id wypisuje `npx wrangler tail` w wierszu `invitation cleanup ...`) i zaprosić ponownie.

### Zaakceptowane ryzyka

- **Klucz service-role w Workerze.** Kompromitacja Workera albo jego sekretów daje pełny dostęp do bazy z pominięciem RLS.
  Ograniczenia: jeden moduł (`src/lib/supabase-admin.ts`), jedna trasa, reguła ESLint zakazująca importu gdzie indziej,
  sprawdzenie roli planisty i istnienia pracownika sesją planisty przed użyciem klucza, brak odczytów danych tym kluczem.
  Rotację klucza w dashboardzie Supabase zatwierdza człowiek.
- **Polityka haseł tylko w aplikacji.** Formularz i trasa sprawdzają regułę z PRD (co najmniej 8 znaków, wielka litera, cyfra,
  znak specjalny), a Supabase ma tylko minimum 8 znaków: sesja z linku zaproszenia mogłaby wywołać `updateUser` wprost i
  ustawić słabsze hasło.
- **Publiczny endpoint odzyskiwania hasła.** Ponowne zaproszenie służy jako reset hasła (brak samodzielnego resetu to brak
  UI, nie blokada serwera), a `/auth/v1/recover` w Supabase pozostaje otwarty. Link trafia wyłącznie do właściciela
  skrzynki.
- **Aktywacja konta zapisywana tylko przez trasę ustawiania hasła.** Lista pokazuje "Zarejestrowany dd.mm.rrrr" na
  podstawie `employees.activated_at`, który ustawia funkcja `mark_account_active` wołana po udanym ustawieniu hasła.
  Błąd tej funkcji jest tylko logowany (konto działa, ale lista nadal pokazuje "Zaproszony"), a konto potwierdzone
  inną drogą niż nasza strona nie zostanie oznaczone.

## Mój grafik pracownika (S-11)

Kroki wdrożenia widoku pracownika (`/my-schedule`), w tej kolejności. Legenda jak wyżej. Wykonuje je autor; agent
niczego na produkcji nie czyta ani nie zmienia. **Nie uruchamiać `npm run smoke` na produkcji.**

Wdrożenie pokazuje pracownikom z kontem także grafiki zatwierdzone wcześniej, w tym testowe, dlatego najpierw przegląd.

### Checklista

1. **[U]** Przegląd zatwierdzonych grafików, przed `db push` i wdrożeniem. Zapytanie tylko do odczytu w SQL Editor
   projektu w chmurze:

   ```sql
   select s.id, s.start_date, s.label, a.approved_at,
          count(*) as roster, count(e.user_id) as with_account
   from public.schedules as s
   join public.schedule_approvals as a on a.schedule_id = s.id
   join public.schedule_employees as r on r.schedule_id = s.id
   join public.employees as e on e.id = r.employee_id
   where s.status = 'approved'
   group by s.id, a.approved_at
   order by s.start_date;
   ```

   - Zatwierdzonego grafiku aplikacja nie usunie, a osoba zaproszona później też go zobaczy, więc przejrzeć trzeba
     wszystkie, nie tylko te z kontami.
   - O usunięciu testowych decyduje autor. To **nieodwracalne**; kaskada usuwa obsadę, skład, przypisania, rekord
     zatwierdzenia i migawki. Dlatego dla każdego grafiku w SQL Editor najpierw sam podgląd:

     ```sql
     select id, start_date, label from public.schedules where id = '<id>';
     ```

     a dopiero po sprawdzeniu, w osobnym uruchomieniu:

     ```sql
     delete from public.schedules where id = '<id>' returning id, start_date, label;
     ```
   - Wynik przeglądu wpisać niżej.
2. **[U]** Migracja: `npx supabase db push` (`20261128120000_my_schedule.sql`: tylko funkcja `public.my_schedule`, bez
   zmian danych, nowych polityk i grantów na tabelach). **Przed** wdrożeniem kodu, inaczej pracownik po zalogowaniu
   trafi na błąd.
3. **[U]** `npm run build`, potem `npx wrangler deploy`.
4. **[U]** Sprawdzenie na telefonie na prawdziwym koncie pracownika, przy włączonym `npx wrangler tail --format pretty`:
   - link z zaproszenia, ustawienie hasła i od razu „Mój grafik”; po wylogowaniu i zalogowaniu to samo;
   - widać tylko własne zmiany z zatwierdzonych grafików;
   - z aktywną sesją adres główny prowadzi na „Mój grafik”;
   - planista ląduje jak dotąd;
   - w logach wynik `ok`, bez `exceededCpu`; czas CPU stron `/my-schedule` i `/my-schedule?past=1` (ta druga czyta
     rok historii) wpisać niżej.

### Wynik (2026-11-29)

- Przegląd zatwierdzonych grafików: wykonany przez autora przed wdrożeniem, nic nie usunięto (liczby grafików nie
  zapisano).
- Migracja i wersja Workera: `db push` i wdrożenie wykonane przez autora po scaleniu PR #22 (`eb6ac1f`);
  identyfikatora wersji Workera nie zapisano.
- Sprawdzenie na koncie pracownika: potwierdzone przez autora (link z zaproszenia i ponowne logowanie, powrót na `/`,
  własny grafik na telefonie, planista bez zmian).
- Czas CPU stron `/my-schedule` i `/my-schedule?past=1`: **nie mierzony**. Zmierzyć przy najbliższej okazji; widok
  `?past=1` czyta rok historii, więc jego koszt rośnie z czasem.

### Wycofanie

`npx wrangler rollback` (cofa kod, nie schemat). Funkcja może zostać w bazie, bo bez aplikacji oddaje pracownikowi
tylko jego dane, albo zostać usunięta nową migracją.

## Nowa wersja grafiku (S-12)

Kroki wdrożenia wersji grafiku, w tej kolejności. Legenda jak wyżej. Wykonuje je autor; agent niczego na produkcji nie
czyta ani nie zmienia. **Nie uruchamiać `npm run smoke` na produkcji.**

Migracja `20261129120000_schedule_versions.sql`:

- dodaje `schedules.series_id` i `schedules.version`, trigger pilnujący daty początkowej wersji 2+ oraz funkcje
  `create_schedule_version` i `discard_schedule_version`;
- tworzy od nowa `my_schedule` (tylko obowiązująca wersja każdej serii, dwie nowe kolumny `changed` i `on_roster`) i
  dodaje `version` oraz `superseded` do widoku `schedule_summaries`;
- nie dodaje polityk RLS ani grantów na tabelach. Istniejące grafiki stają się seriami o numerze 1; nic widocznego się
  nie zmienia.

**Kolejność: `db push`, potem kod.** Obecny kod działa na nowym schemacie (czyta jawnie wybrane kolumny). Odwrotnie
nie: nowy kod bez migracji kończy strony grafików błędem („Mój grafik” pokazuje wtedy tygodnie jak przed wersjami).

### Checklista

1. **[U]** Przed wdrożeniem domknąć kroki produkcyjne S-11 (sekcja wyżej), przede wszystkim przegląd zatwierdzonych
   grafików. `db push` zastosuje **wszystkie** brakujące migracje, także S-11, jeśli nie ma jej jeszcze na produkcji
   (`npx supabase migration list` pokazuje, których brakuje).
2. **[U]** Migracja: `npx supabase db push`.
3. **[U]** `npm run build`, potem `npx wrangler deploy`.
4. **[U]** Sprawdzenie przepływu na produkcji przy włączonym `npx wrangler tail --format pretty`, na grafiku testowym z
   dwiema osobami z kontami, do których autor ma dostęp. Pracownicy logują się na telefonie:
   - planista zatwierdza grafik (wersja 1), obie osoby widzą swój tydzień;
   - „Utwórz nową wersję” na stronie obsadzania prowadzi na szkic wersji 2; jedną osobę zdjąć ze składu, drugiej zmienić
     dzień. Przed zatwierdzeniem obie osoby nadal widzą wersję 1 bez żadnej zmiany;
   - po zatwierdzeniu osoba z nowej wersji widzi **tylko ją**, z napisem „Grafik zmieniony: to nowa wersja tego
     tygodnia.”;
   - osoba usunięta widzi kartę z okresem, czasem zatwierdzenia i „Grafik na te dni został zmieniony i nowa wersja Cię
     nie obejmuje.”, bez listy dni;
   - na liście grafików wersja 1 ma status „Zastąpiony”;
   - „Utwórz nową wersję” jeszcze raz (wersja 3): pracownicy nic nie widzą; „Odrzuć szkic wersji” wraca na listę;
   - w logach wynik `ok`, bez `exceededCpu`; czas CPU strony `/schedules/<id>/assign` (czyta teraz wersje serii, a w
     szkicu wersji także migawkę obowiązującej), `/my-schedule` i żądań tworzenia, odrzucania i zatwierdzania wpisać
     niżej. Wyzwalacz powrotu do planu Paid jak w „Decyzja o planie konta”.
5. **[U]** Grafik testowy zostaje i pracownicy go widzą: zatwierdzonej wersji aplikacja nie usunie. Jeśli ma zniknąć,
   usunąć w SQL Editor **całą serię** (usunięcie samej najnowszej wersji przywróciłoby pracownikom poprzednią). To
   **nieodwracalne**, więc najpierw sam podgląd:

   ```sql
   select id, start_date, label, version, status
   from public.schedules
   where series_id = (select series_id from public.schedules where id = '<id>')
   order by version;
   ```

   a dopiero po sprawdzeniu, w osobnym uruchomieniu:

   ```sql
   delete from public.schedules
   where series_id = (select series_id from public.schedules where id = '<id>')
   returning id, start_date, label, version;
   ```

### Wynik (wdrożone 2026-11-30)

- Kroki produkcyjne S-11 domknięte (data): potwierdzone przez autora przy kroku 4.7 (2026-11-30); daty przeglądu, liczby
  grafików i usuniętych nie zapisano.
- Migracja i wersja Workera: PR #23 scalony 2026-11-30 (`ae50fcc`), `db push` i wdrożenie wykonane przez autora; wersji
  Workera nie zapisano.
- Sprawdzenie na telefonie (osoba w nowej wersji, osoba usunięta, szkic wersji): przepływ działa na produkcji, także
  widok pracownika na telefonie (potwierdzenie autora, krok 4.8).
- Czas CPU i wyniki z `wrangler tail`: p50 7,2 ms, p99 33,46 ms, bez `exceededCpu`. Wartości podane przez autora; nie
  zapisano, których tras dotyczą ani liczby żądań. p99 nadal przekracza limit 10 ms planu Workers Free ponad
  trzykrotnie; bez `exceededCpu` decyzja z 2026-11-28 (zostajemy na tym planie bez zmian) pozostaje.

### Wycofanie

`npx wrangler rollback` cofa kod, nie schemat. Po cofnięciu pracownicy nadal dostają tylko obowiązujące wersje
(rozstrzyga o tym SQL), osoba usunięta z nowej wersji widzi tydzień z samymi „brak zmiany”, a zmiana daty w szkicu
wersji kończy się błędem 500. Kolumny i funkcje mogą zostać w bazie; cofnięcie schematu to osobna, nowa migracja.

## Nieobecności zgłaszane przez pracownika (S-13)

Kroki wdrożenia zgłoszeń pracownika (`/my-absences`), w tej kolejności. Legenda jak wyżej. Wykonuje je autor; agent
niczego na produkcji nie czyta ani nie zmienia. **Nie uruchamiać `npm run smoke` na produkcji.**

Migracja `20261130120000_employee_absences.sql`:

- dodaje `absences.reported_by` (istniejące wiersze: `planner`), trzy polityki pracownika (odczyt, zgłoszenie i
  usunięcie własnych) oraz wyzwalacze limitu i przejęcia wpisu przez planistę;
- niczego istniejącego nie zmienia i nic widocznego się przez nią nie pojawia, ale **od `db push`** pracownik z kontem
  może przez PostgREST czytać swoje nieobecności oraz zgłaszać i usuwać własne zgłoszenia, jeszcze przed wdrożeniem
  kodu.

**Kolejność: `db push`, potem kod.** Obecny kod działa na nowym schemacie. Odwrotnie nie: nowy kod bez migracji kończy
strony nieobecności, `/my-absences` i obsadzanie błędem.

Znane ograniczenie (przegląd implementacji, F1, pominięte): limit 10 liczy tylko zgłoszenia, które się nie skończyły,
więc nie ogranicza narastania wpisów w czasie: jedno konto może z czasem zapełnić 500 wierszy listy nieobecności
planisty i wypchnąć z niej starsze wpisy.

### Checklista

1. **[U]** Scalić PR po zielonym CI i pobrać `master`.
2. **[U]** `npx supabase migration list` (powinna brakować tylko migracji S-13), potem `npx supabase db push`.
3. **[U]** `npm run build`, potem `npx wrangler deploy`.
4. **[U]** Sprawdzenie na produkcji przy włączonym `npx wrangler tail --format pretty`, na koncie pracownika, do
   którego autor ma dostęp:
   - pracownik na telefonie: „Mój grafik” → „Moje nieobecności”, zgłoszenie L4 na przyszły dzień, ostrzeżenie przy
     drugim zgłoszeniu na te same dni, usunięcie;
   - planista: na `/absences` zgłoszenie ma „Zgłoszona przez pracownika”; po zmianie dat oznaczenie znika, a pracownik
     traci przycisk „Usuń”;
   - planista: przy zgłoszeniu na dzień ze zmianą w zatwierdzonym grafiku testowym jest link do tego grafiku;
   - w logach wynik `ok`, bez `exceededCpu`; czas CPU `/absences`, `/absences?all=1` (czyta po dwa zapytania na każdy
     sprawdzany grafik, do 15), `/my-absences` i `POST /api/my-absences` wpisać niżej. Wyzwalacz powrotu do planu Paid
     jak w „Decyzja o planie konta”;
   - testowe nieobecności usunąć jako planista.

### Wynik (wdrożone 2026-12-01)

- PR #25 scalony 2026-12-01 (`c3f29e1`); `db push` i wdrożenie wykonane przez autora; wersji Workera nie zapisano.
- Przepływ na produkcji (potwierdzenie autora): pracownik zgłasza i usuwa nieobecność, a planista widzi ją z
  „Zgłoszona przez pracownika”. Osobno nie zapisano sprawdzenia przejęcia po zmianie dat ani linku do zatwierdzonego
  grafiku.
- Testowe nieobecności z produkcji usunięte (potwierdzenie autora, 2026-12-01).
- Czas CPU i wyniki z `wrangler tail`: p50 8,23 ms, p99 55,33 ms, bez `exceededCpu` i błędów 5xx. Wartości podane przez
  autora; nie zapisano, których tras dotyczą ani liczby żądań. p99 przekracza limit 10 ms planu Workers Free ponad
  pięciokrotnie i jest wyższe niż po S-12 (33,46 ms); bez `exceededCpu` zostajemy na tym planie. Wyzwalacz powrotu do
  Paid jak w „Decyzja o planie konta”; pierwszym kandydatem do sprawdzenia przy `exceededCpu` są odczyty kolizji na
  `/absences` (przegląd implementacji, F3).
- Punkt 5.6 planu przyjęty przez autora mimo p99 ponad limit: kryterium „mieści się w limicie” spełnia mediana, nie
  ogon rozkładu.

### Wycofanie

`npx wrangler rollback` cofa kod, nie schemat. Polityki pracownika zostają, więc zgłoszenia nadal byłyby możliwe przez
PostgREST; aby je zamknąć, potrzebna jest nowa migracja usuwająca polityki `insert` i `delete` pracownika. Kolumna
`reported_by` może zostać, bo starszy kod jej nie czyta. Istniejące zgłoszenia też zostają: liczą się w regułach jak
wpisy planisty, ale bez oznaczenia, a pracownik nie usunie ich w aplikacji; w razie potrzeby usuwa je planista.

## Wniosek o urlop (S-14)

Kroki wdrożenia wniosków urlopowych, w tej kolejności. Legenda jak wyżej. Wykonuje je autor; agent niczego na
produkcji nie czyta ani nie zmienia. **Nie uruchamiać `npm run smoke` na produkcji.**

Migracja `20261201120000_vacation_requests.sql`:

- nie dodaje kolumn ani grantów: dodaje wyzwalacz, który urlopowi pracownika nadaje status `requested`, zastępuje
  polityki zgłoszenia i usunięcia pracownika, zmienia limit (osobno 10 wniosków i 10 pozostałych zgłoszeń) i dodaje
  wyzwalacz, który odrzuca zmianę rodzaju lub dat wniosku przez planistę;
- nie zmienia danych, ale **od `db push`** pracownik z kontem może przez PostgREST złożyć wniosek, jeszcze przed
  wdrożeniem kodu; obecny kod pokaże go planiście jako „Wnioskowana” z linkiem „Edytuj”, a próba zmiany skończy się
  ogólnym błędem.

**Kolejność: `db push`, potem kod.** Obecny kod działa na nowym schemacie. Nowy kod bez migracji pokazałby pracownikowi
wniosek o urlop w formularzu, a każde złożenie kończyłoby się błędem.

Znane ograniczenia:

- do S-15 wniosku nie można zaakceptować ani odrzucić; planista może go tylko usunąć, a pracownik widzi wtedy, że
  wniosek zniknął;
- powiadomieniem jest tylko licznik w aplikacji (panel i lista nieobecności);
- licznik obejmuje też wnioski z minionymi dniami; pracownik ich nie usunie, robi to planista.

### Checklista

1. **[U]** Scalić PR po zielonym CI i pobrać `master`.
2. **[U]** `npx supabase migration list` (powinna brakować tylko migracji S-14), potem `npx supabase db push`.
3. **[U]** `npm run build`, potem `npx wrangler deploy`.
4. **[U]** Sprawdzenie na produkcji przy włączonym `npx wrangler tail --format pretty`, na koncie pracownika, do
   którego autor ma dostęp:
   - pracownik na telefonie: „Moje nieobecności”, wniosek o urlop na przyszłe dni, „Status: Wnioskowana”;
   - planista: liczba wniosków na `/planner` i `/absences`, „Pokaż wnioski”, strona wniosku bez formularza;
   - pracownik usuwa wniosek (albo robi to planista) i licznik maleje;
   - w logach wynik `ok`, bez `exceededCpu`; czas CPU `/planner`, `/absences`, `/absences?requests=1`, `/my-absences`
     i `POST /api/my-absences` wpisać niżej. Wyzwalacz powrotu do planu Paid jak w „Decyzja o planie konta”;
   - testowe wnioski usunięte.

### Wynik (wdrożone 2026-12-02)

- PR #27 scalony 2026-12-02 (`9c336be`), CI na `master` zielone (sprawdził agent w GitHub Actions); `db push` przed
  wdrożeniem Workera i wdrożenie wykonane przez autora; wersji Workera nie zapisano.
- Przepływ na produkcji (potwierdzenie autora): pracownik składa i usuwa wniosek o urlop, a planista widzi go w
  liczniku. Osobno nie zapisano sprawdzenia widoku na telefonie, statusu „Wnioskowana”, spadku licznika po usunięciu,
  widoku „Pokaż wnioski” ani strony wniosku bez formularza.
- Testowe wnioski z produkcji usunięte (potwierdzenie autora, 2026-12-02).
- Czas CPU z `wrangler tail`: p50 9,66 ms, p99 38,33 ms, bez `exceededCpu` i błędów 5xx. Wartości podane przez autora;
  nie zapisano, których tras dotyczą ani liczby żądań. Mediana mieści się w limicie 10 ms planu Workers Free z zapasem
  0,34 ms (po S-13: 8,23 ms), a p99 przekracza go prawie czterokrotnie, choć jest niższe niż po S-13 (55,33 ms). Nie
  wiadomo, czy różnica mediany wynika z S-14 (nowy odczyt na `/planner` i `/absences`), czy z innego zestawu żądań.
- Punkt 4.6 planu przyjęty przez autora jak przy S-13: kryterium „mieści się w limicie” spełnia mediana, nie ogon
  rozkładu. Bez `exceededCpu` zostajemy na planie Free; wyzwalacz powrotu do Paid jak w „Decyzja o planie konta”.
- Zalecenie (nie decyzja autora): przy S-15 zmierzyć czas CPU osobno dla `/planner` i `/absences`, bo zapas mediany
  jest mały, a S-15 dołoży do tych stron kolejną pracę.

### Wycofanie

`npx wrangler rollback` cofa kod, nie schemat. Po cofnięciu pracownik złoży wniosek już tylko z pominięciem aplikacji;
aby to zamknąć, potrzebna jest nowa migracja przywracająca poprzednią politykę `insert`. Złożone wnioski zostają:
starszy kod pokazuje je planiście jako „Wnioskowana” i pozwala je usunąć. Pokaże przy nich także formularz edycji;
zapis ze zmianą rodzaju lub dat skończy się ogólnym błędem, bo wyzwalacz zostaje.

## Decyzja o wniosku urlopowym (S-15)

Kroki wdrożenia akceptacji i odrzucania wniosków, w tej kolejności. Legenda jak wyżej. Wykonuje je autor; agent
niczego na produkcji nie czyta ani nie zmienia. **Nie uruchamiać `npm run smoke` na produkcji.**

Migracja `20261202120000_vacation_decisions.sql`:

- dodaje funkcję `decide_leave_request` (jedyny zapis decyzji) i dwa wyzwalacze, które odmawiają planiście zmiany
  rodzaju lub dat oraz usunięcia wniosku, czekającego i rozstrzygniętego; zastępują one blokadę z S-14;
- nie zmienia danych i nie dodaje kolumn, polityk ani grantów na tabelach.

**Kolejność: `db push`, potem kod.** Między nimi przycisk „Usuń wniosek” obecnego kodu kończy się błędem. Nowy kod bez
migracji nie zapisałby żadnej decyzji.

Znane ograniczenia:

- decyzji nie da się cofnąć w aplikacji, a rozstrzygniętego wniosku nie usunie ani planista, ani pracownik;
- podgląd wpływu obejmuje najwyżej 30 grafików, w których osoba ma zmiany w oknie wniosku;
- o decyzji nie idzie żaden e-mail; pracownik widzi status w aplikacji;
- odrzucone wnioski nie mają limitu i zostają na liście nieobecności.

### Checklista

1. **[U]** Pomiar przed wdrożeniem (obecny kod): w terminalu
   `npx wrangler tail shiftly --format json > $env:TEMP\tail-przed.json`, potem jako planista otworzyć po około 10 razy
   `/planner` i `/absences`, i przerwać `Ctrl+C`. Czas CPU to pole `cpuTime` (ms) przy adresie żądania; osobno dla obu
   tras zapisać niżej medianę i najwyższą wartość. Pliku z logiem nie dodawać do repozytorium.
2. **[U]** Scalić PR po zielonym CI i pobrać `master`.
3. **[U]** `npx supabase migration list` (powinna brakować tylko migracji S-15), potem `npx supabase db push`.
4. **[U]** `npm run build`, potem `npx wrangler deploy`.
5. **[U]** Sprawdzenie na produkcji przy włączonym
   `npx wrangler tail shiftly --format json > $env:TEMP\tail-po.json`, na koncie pracownika, do którego autor ma
   dostęp, z testowym zatwierdzonym grafikiem, w którym ta osoba ma zmianę dziś lub później (pracownik nie złoży
   wniosku o minione dni), i ze szkicem jego nowej wersji:
   - pracownik składa wniosek o urlop na dzień tej zmiany;
   - planista: `/absences`, „Pokaż wnioski”, „Podgląd”; sekcja „Wpływ na grafik” pokazuje tę zmianę w obu wersjach;
     „Zaakceptuj” i potwierdzenie; strona pokazuje „Status: Zatwierdzona” bez przycisków;
   - pracownik widzi „Status: Zatwierdzona” bez „Usuń” i dopisek pod zmianą na „Mój grafik”; planista widzi w szkicu
     naruszenie krytyczne, a w zatwierdzonym grafiku sekcję „Kolizje z nieobecnościami”;
   - drugi wniosek: „Odrzuć”, pracownik widzi „Status: Odrzucona”;
   - w logach wynik `ok`, bez `exceededCpu`; czas CPU `/planner`, `/absences`, `/absences/<id>` czekającego wniosku i
     `/my-schedule` osobno zapisać niżej. Wyzwalacz powrotu do planu Paid jak w „Decyzja o planie konta”.
6. **[U]** Usunąć testowe wnioski w SQL Editor projektu w chmurze (aplikacja ich nie usunie). To **nieodwracalne**, więc
   najpierw podgląd; w wyniku będą też prawdziwe wnioski, których nie ruszać:

   ```sql
   select a.id, e.last_name, e.first_name, a.status, a.start_date, a.end_date
   from public.absences as a
   join public.employees as e on e.id = a.employee_id
   where a.type = 'vacation' and (a.status = 'requested' or a.reported_by = 'employee')
   order by a.start_date;
   ```

   a dopiero po sprawdzeniu, w osobnym uruchomieniu, po jednym:

   ```sql
   delete from public.absences where id = '<id>' returning id, status, start_date, end_date;
   ```

   Testowy grafik zostaje, bo zatwierdzonej wersji aplikacja nie usunie; usunięcie całej serii opisuje sekcja „Nowa
   wersja grafiku (S-12)”, krok 5. Szkic nowej wersji z kroku 5 odrzucić („Odrzuć szkic wersji” na stronie obsadzania),
   a logi `tail-*.json` usunąć z `$env:TEMP`, bo zawierają dane żądań produkcyjnych.

### Wynik (wdrożone 2026-12-03)

- PR #29 scalony 2026-12-03 (`f0f4f69`), CI na `master` zielone (sprawdził agent w GitHub Actions); `db push` i
  wdrożenie wykonane przez autora; wersja Workera z logów: `20691d38`.
- **Pomiaru CPU przed wdrożeniem nie wykonano** (krok 1, punkt 4.4 planu), więc punkt zostaje niezaznaczony. Dla
  `/planner` i `/absences` strata jest mała: na `/planner` S-15 zmieniło jedno słowo w tekście, a na `/absences` podpis
  linku przy rozpatrzonym wniosku, liczbę w uwadze o obciętej liście i dokładne zliczanie w odczycie listy. Nowa praca
  Workera jest na `/absences/<id>`, `/my-schedule` i stronie zatwierdzonego grafiku. Ostatni zapisany pomiar
  poprzedniego kodu to ten po S-14 (p50 9,66 ms, p99 38,33 ms, bez rozbicia na trasy).
- `db push` przed wdrożeniem (4.5) i sprawdzenie na produkcji z usunięciem testowych wniosków (4.6): potwierdzenie
  autora, 2026-12-03. Wyników poszczególnych kroków sprawdzenia nie zapisano.
- Czas CPU po wdrożeniu (4.7), z `wrangler tail` autora, 2026-12-03, 08:13–08:16 UTC: 46 żądań, wszystkie `ok` i 200,
  bez `exceededCpu`, wyjątków i wpisów w logach; łącznie p50 5 ms, p99 11 ms.

  | Trasa (GET)     | Żądań | Mediana | Najwięcej |
  | --------------- | ----- | ------- | --------- |
  | `/planner`      | 12    | 3 ms    | 5 ms      |
  | `/my-absences`  | 11    | 7 ms    | 10 ms     |
  | `/absences`     | 10    | 7 ms    | 11 ms     |
  | `/my-schedule`  | 10    | 4,5 ms  | 6 ms      |
  | `/absences/<id>` | 2    | 4 ms    | 4 ms      |
  | `/schedules`    | 1     | 11 ms   | 11 ms     |

- W tym pomiarze mediana łączna (5 ms) i mediany pięciu z sześciu tras mieszczą się w limicie 10 ms planu Workers
  Free. Ponad limit były dwa żądania po 11 ms, oba `ok`: jedno z dziesięciu na `/absences` i jedyne na `/schedules`
  (lista grafików, której S-15 nie zmieniało). Z p50 9,66 ms po S-14 tych liczb nie da się porównać, bo nie wiadomo,
  jakie żądania tam mierzono.
- Drugi pomiar, po przeglądzie fazy 4, z `wrangler tail` autora, 2026-12-03, 08:41 UTC, sama strona wniosku
  `/absences/<id>`: 10 żądań, wszystkie `ok` i 200, bez `exceededCpu`; mediana 10,5 ms, najwięcej 36 ms (pierwsze
  żądanie; pozostałych dziewięć: 8–13 ms, mediana 10 ms). **Mediana tej strony nie mieści się w limicie 10 ms**
  (5 z 10 żądań ponad limit). Wyzwalacz powrotu do Paid z „Decyzja o planie konta” (wynik inny niż `ok` albo błąd
  1102) w żadnym z dwóch pomiarów nie wystąpił. **Decyzja autora (2026-12-03): mimo to zostajemy na planie Workers
  Free.**
- Mierzony wniosek był czekający (potwierdzenie autora; z logów tego nie widać).
- Czego pomiary nie obejmują: liczby zmian w podglądzie z logów nie widać; nie zmierzono strony zatwierdzonego grafiku
  (`/schedules/<id>/assign`) ani trasy decyzji.
- Sprzątanie po sprawdzeniu i pomiarach zrobione (potwierdzenie autora, 2026-12-03).

### Wycofanie

`npx wrangler rollback` cofa kod, nie schemat. Starszy kod na nowym schemacie nie usunie wniosku („Usuń wniosek” kończy
się błędem), bo blokada jest w bazie. Aby przywrócić planiście usuwanie i blokadę z S-14, potrzebna jest nowa migracja,
która odtwarza wyzwalacz S-14, usuwa dwa nowe i funkcję decyzji. Rozstrzygnięte wnioski zostają.

Pułapki wycofania:

- przy czekającym wniosku starszy kod radzi dodać nieobecność ręcznie, a potem usunąć wniosek; bez nowej migracji
  usunięcie się nie uda i zostaną dwa wpisy: zatwierdzony urlop i nadal czekający wniosek;
- rozstrzygniętym wnioskom starszy kod daje formularz i usuwanie, których zmiana rodzaju lub dat i usunięcie kończą się
  błędem, dopóki nie ma nowej migracji;
- blokada z S-14 obejmuje tylko czekające wnioski, więc po jej przywróceniu rozstrzygnięte da się usunąć albo
  przerobić; odrzucony zmieniony na L4 pozostałby `rejected` i reguły by go pominęły.
