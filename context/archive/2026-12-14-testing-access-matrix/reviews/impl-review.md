<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Kompletna macierz dostępu (testing-access-matrix)

- **Plan**: context/changes/testing-access-matrix/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-15
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 7 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Dowody: wszystkie elementy planu faz 1–6 oceniono jako MATCH (przegląd plików w całości). Polecenia Automated uruchomione w tym przeglądzie na `e02e7fd`: `npm run lint`, `npx astro check` (0 błędów), `npm test` (2925), `npm run test:access` (766/766); po przebiegu brak nasłuchu na porcie 4323 i brak wierszy `Access-` oraz kont `access-`. `npm run build` i `npm run smoke` nie były uruchamiane lokalnie: pokrywają je joby `ci`, `smoke` i `access` zielone na PR #40 (`8a0fcb5`), a `e02e7fd` zmienia tylko `plan.md` i `change.md`. Kroki ręczne 6.3 i 6.4 potwierdził autor; dla 6.3 jest dowód w CI, 6.4 (produkcja) nie był sprawdzalny w tym przeglądzie.

Zakres: brak naruszeń listy „What We're NOT Doing" (brak migracji i zmian grantów, funkcje triggerowe zachowały `EXECUTE`, bez `service_role`, smoke i e2e nietknięte, bez UI). Drobne dodatki ponad plan, wszystkie nieszkodliwe: sprawdzenie numeru portu w `e2e-server.mjs`, `NO_PROXY` w `vitest.access.config.ts`, wiersz pracownika powiązany z kontem planisty w danych sond, wynik `not_exposed`, sprawdzenie tekstu „Brak dostępu” przy odmowach stron, szerszy glob z kontrolą rozszerzeń, deklaracja `graphql_public.graphql`, edycje punktów migracji i CI w `CLAUDE.md`, zmiana `removeTestData` (sprzątanie grafików i zmian).

Pytania bezpieczeństwa, które recenzent sprawdził i wyszły czyste: strażnik lokalnej bazy (`new URL().hostname` równe `127.0.0.1` lub `localhost`, odrzuca `127.0.0.1.evil.com`, `localhost.`, `127.0.0.1@evil.com`) działa przed pierwszym żądaniem w obu plikach, które piszą; każdy `update` i `delete` aktora idzie przez `changing`, `removing` albo filtr po `id` (`filterOfTheRun` odrzuca wartość `undefined`); aplikacja pod testem nie dostaje klucza service-role; odczyt katalogu ma jawne `--local`; nic w `src/` ocenianego przez bramkę nie czyta innej ścieżki niż `requestPathname`; `invite.ts` sprawdza rolę przed `createAdminClient()` i odmawia też `null` i `undefined`.

Ostrzeżenie recenzenta o różnicy lokalnie i w CI (publikacja `supabase_realtime`, `graphql_public`, `MAINTAIN`) zostało rozstrzygnięte przez zielony job `access` na świeżym stosie CI; zostaje drobna uwaga F8.

## Findings

### F1 — Sprzątanie po ogólnych prefiksach może usunąć dane autora

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: tests/access/support/database.ts:58-76
- **Detail**: `removeTestData` (na początku i na końcu każdego pliku) usuwa kluczem service-role wszystkie wiersze `employees.last_name`, `schedules.label` i `shifts.name` pasujące do `Access-%` oraz wszystkie konta pasujące do `^access-[^@]+@example\.com$`. „Access-” to zwykłe słowo, w odróżnieniu od `E2E-`, a lokalna baza ma dane autora i nigdy nie jest resetowana. Pracownik `Access-…`, zmiana `Access-control` albo konto `access-test@example.com` zniknęłyby po cichu, a usunięcie pracownika kaskadą zabiera nieobecności i przypisania. Przed pierwszym przebiegiem w bazie autora takich wierszy nie było (sumy wierszy przed i po są równe), więc nic nie zostało utracone; ryzyko jest przyszłe. Drugi, równoległy `npm run test:access` też wyczyściłby fikcje pierwszego: plik tras ma straż portu, plik bazy nie.
- **Fix**: Zawęź wzorce do tego, co generuje sam test: wiersze `^Access-[0-9]{13}-` (filtr `match` PostgREST, np. `.filter(column, "match", "^Access-[0-9]{13}-")`) i konta `^access-[0-9]{13}-[^@]+@example\.com$`; `runId` to `Date.now()`, więc zawsze ma 13 cyfr.
  - Strength: Wiersz lub konto autora musiałoby zawierać w nazwie znacznik czasu w milisekundach po „Access-”, co jest praktycznie niemożliwe; zmiana to dwa wzorce w jednym pliku.
  - Tradeoff: Nie chroni przed drugim równoległym przebiegiem (jego wiersze też pasują); to zostaje udokumentowanym ograniczeniem (jeden przebieg naraz).
  - Confidence: HIGH — wszystkie nazwy w `fixtures.ts`, `routes.test.ts` i `database.ts` budowane są z `runId` w tym samym kształcie.
  - Blind spot: Nie sprawdzono, czy `match` na kolumnach `text` działa przez `supabase-js` tak samo w CI (ten sam PostgREST, więc oczekiwane tak).
- **Decision**: FIXED via Fix now — `NAME_PATTERN = "^Access-[0-9]{13}-"` z `regexMatch` i konta `^access-\d{13}-` w `tests/access/support/database.ts`; przebieg `test:access` posprzątał swoje wiersze (0 pozostałości, wiersze autora bez zmian), a wzorzec nie pasuje do `Access-control` ani do krótkiego numeru. Drugi równoległy przebieg nadal przeszkadza pierwszemu; opisane w `CLAUDE.md`.

### F2 — Powrót bramki do `context.url.pathname` wykryje tylko job `access`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/middleware.ts:30
- **Detail**: Nic w `npm test` ani w lint nie wiąże `middleware.ts` z `requestPathname`; regresję złapią dopiero próby z zakodowanymi adresami z `npm run test:access` (przyznaje to `CLAUDE.md`). Job `access` biegnie na każdym PR, więc luka jest wąska, ale tani strażnik wcześniej daje szybszy sygnał.
- **Fix**: Dodaj regułę ESLint `no-restricted-properties` na `context.url.pathname` (albo `no-restricted-syntax`) dla `src/middleware.ts`, z komunikatem odsyłającym do `requestPathname`.
- **Decision**: FIXED via Fix now — blok `gatePathConfig` w `eslint.config.js` (`no-restricted-syntax`) dla `src/middleware.ts`, dwa selektory: `context.url.pathname` i destrukturyzacja `{ pathname } = context.url`. Sprawdzone na tymczasowo zepsutym middleware: oba selektory dały błąd z komunikatem, plik przywrócony.

### F3 — Próby z zakodowanymi adresami: tylko 8 tras ma moc wykrywania, a surowe formy nie docierają do serwera

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/testing/access-routes.ts:259, tests/access/routes.test.ts:49-59, tests/access/support/http.ts:28
- **Detail**: Próby obejścia na trasach, w których `[id]` nie jest ostatnim segmentem (`/assign`, `approve`, `assignments`, `generated`, `versions`, `invite`, `decision`), nie mogłyby poczerwienieć przy starym błędzie, bo żadna otwarta ścieżka nie kończy się takim przyrostkiem (badanie §1: „zbieg okoliczności”); wykrywanie niosą osiem tras z `[id]` na końcu (potwierdza to próba czerwieni: 112 komórek). Wszystkie trzy segmenty są kodowane procentowo i idą przez `fetch`, który parsuje adres: surowy `\`, surowe `..` i `%2e%2e` nigdy nie docierają do serwera w żadnym teście, więc zgodność routera i bramki dla tych form sprawdzają tylko testy czystych funkcji. Podobnie lista plików serwowanych przed bramką porównuje `public/`, a faktycznie serwowane jest też `dist/client` (`_astro/*`, `_headers`); dziś nic poza `public/` tam nie trafia.
- **Fix**: Dodaj jedną sondę na surowym gnieździe (`node:net`) wysyłającą `GET /employees/..\..\auth\signin` i `GET /employees/%2e%2e/` jako anonim, z oczekiwaniem odmowy jak dla zwykłego adresu; opcjonalnie porównaj `dist/client` bez `_astro/` z listą.
  - Strength: Zamyka lukę między testami czystych funkcji a tym, co realnie dostaje router; jedna sonda w istniejącym pliku.
  - Tradeoff: Własny klient HTTP w teście i zależność od tego, jak workerd parsuje surowe żądanie, co może wymagać dopracowania oczekiwań.
  - Confidence: MED — nie sprawdzono, co workerd i router robią z surowym `\` i `%2e%2e`.
  - Blind spot: Zachowanie brzegu Cloudflare przed Workerem pozostaje niezbadane (kroku 6.4 dotyczy tylko jednego adresu).
- **Decision**: FIXED via Fix now, z korektą oczekiwania — sprawdzenie `new URL` pokazało, że surowe `..` i `%2e%2e` zwijają się do ścieżki publicznej (`/employees/%2e%2e/` → `/`), więc sonda nie oczekuje „odmowy”, tylko tej samej odpowiedzi (status, `location`, tekst „Brak dostępu”) co dla zwiniętego adresu. Dodano `sendRaw` (`tests/access/support/http.ts`, gniazdo `node:net`) i 9 sond w `routes.test.ts` (3 adresy × anonim, konto bez roli, pracownik); wszystkie zielone za pierwszym razem, więc workerd i router czytają te formy tak samo jak bramka. Nie sprawdzono, czy sondy czerwienieją przy starym błędzie `context.url.pathname` (tamten błąd dotyczył formy `%5C`, którą pokrywają wcześniejsze próby). Lista `dist/client` nie została dodana.

### F4 — Przerwany przebieg może zostawić serwer na porcie 4323

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/access/support/server.ts:99, 125-136
- **Detail**: Poza Windows serwer startuje w osobnej grupie procesów (`detached`), więc Ctrl+C lub SIGTERM wysłane do vitest go nie dosięga; jeśli `afterAll` nie zadziała, `astro preview` i workerd trzymają port, a następny przebieg odmawia startu („stop it first”) bez wskazania procesu. Na Windows `taskkill` jest tylko w `stop()`, choć wspólna konsola zwykle kończy drzewo.
- **Fix**: W `startServer` zarejestruj procedurę zabijającą drzewo na `exit` i `SIGINT`, a w komunikacie odmowy wypisz pid procesu nasłuchującego (albo wskaż, jak go znaleźć).
- **Decision**: FIXED via Fix now — `tests/access/support/server.ts`: `process.once` na `exit`, `SIGINT` i `SIGTERM` kończy drzewo procesów (zdejmowane w `stop()`), a komunikat zajętego portu podaje polecenia do znalezienia i zabicia procesu (Windows i Linux). Zwykły przebieg nadal sprząta (port wolny po przebiegu); ścieżek sygnałów nie dało się sprawdzić na Windows.

### F5 — Sonda „jedenasty zgłoszony” nie przypina liczby 10

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: tests/access/database-recipes.ts:510-518
- **Detail**: Sonda dodaje 10 otwartych zgłoszeń pracownika, ale wcześniejsze sondy zostawiają mu już ok. 6–7 takich wierszy (własny wpis, zapasy z odrzuconych `update` i `delete` innych aktorów), więc przy sprawdzeniu istnieje ok. 16–17. Próg zmieniony z 10 na dowolną wartość do ok. 16 zostaje zielony; komunikat „at most 10” porównywany jest tylko jako tekst. Dokładny próg pokrywa smoke test, więc to słabość sondy, a nie dziura.
- **Fix**: Przed sondą usuń (po `id`) inne otwarte zgłoszenia tej osoby, potem przytrzymaj dokładnie 10 i dodaj kontrolę „dziesiąty przechodzi”.
- **Decision**: FIXED via Fix now — `holdReports` i `clearReports` w `tests/access/database-recipes.ts` czyszczą (po `id`) zgłoszenia tej osoby i przytrzymują dokładnie 9 albo 10; nowy przypadek „a tenth report that has not ended” (`employee: own`) w deklaracji, jedenasty nadal `PT429`. Zielone; zaostrzenie próbą z podmienionym progiem w bazie nie było wykonane (zmiana funkcji w lokalnej bazie autora poza skalą tego ustalenia).

### F6 — Komentarz z napisem `import.meta.glob(` unieważnia ochronę przed starą listą tras

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/route-tests/access-matrix.test.ts:18
- **Detail**: Vitest zostawia moduł poza pamięcią podręczną tylko wtedy, gdy jego tekst zawiera dokładnie `import.meta.glob(`. Komentarz w linii 18 (instrukcja „pisz bez argumentu typu”) zawiera ten sam napis, więc późniejsze `import.meta.glob<…>(` w wywołaniu nadal przeszłoby tę heurystykę, a lista tras zamarzłaby po cichu (nowy plik w `src/pages` przechodziłby niezauważony).
- **Fix**: Przepisz komentarz tak, by nie zawierał ciągu `import.meta.glob(` (np. „wywołanie `import.meta.glob`, bez argumentu typu”).
- **Decision**: FIXED via Fix now — komentarz w `src/lib/route-tests/access-matrix.test.ts` nie zawiera już ciągu `import.meta.glob(`; wywołanie w linii 22 bez zmian.

### F7 — Dokumentacja: nieaktualna notatka i dwa niedokładne odwołania

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:168 (§6.6), context/foundation/test-plan.md:147 (§6.4), CLAUDE.md (punkt `npm run test:access`)
- **Detail**: (1) §6.6 mówi, że publikacji `supabase_realtime` na świeżej bazie CI nie sprawdzono przed pierwszym przebiegiem; job `access` przeszedł już na PR #40, więc notatka jest nieaktualna. (2) §6.4 uzasadnia deklarację `UPDATE` na całe `shifts` jako „decyzję przyjętą (§7)”, a w §7 jej nie ma; źródłem jest przegląd `shift-dictionary` (F8, `SKIPPED`: planista jest zaufanym użytkownikiem). (3) `CLAUDE.md` pisze konta `access-<runId>-<actor>`, a kod tworzy także `…-db-<actor>` i `…-<actor>-signout`.
- **Fix**: Zaktualizuj §6.6 (publikacja potwierdzona zielonym jobem `access` na PR #40, 2026-12-15), popraw w §6.4 źródło decyzji o `shifts` i uzupełnij wzorzec nazw kont w `CLAUDE.md`.
- **Decision**: FIXED via Fix now — `test-plan.md` §6.6 (publikacja `supabase_realtime` potwierdzona zielonym jobem `access` na PR #40) i §6.4 (źródło decyzji o `shifts`: przegląd `shift-dictionary` F8), `CLAUDE.md` (trzy kształty nazw kont, 13-cyfrowy `runId`, jeden przebieg naraz).

### F8 — Katalog zakłada Postgres 17, a nic tego nie sprawdza

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/access/catalog.sql:70
- **Detail**: Zapytanie pyta o uprawnienie `MAINTAIN`, które istnieje od Postgres 17. `supabase/config.toml` ustawia `major_version = 17` i job `access` przeszedł, ale gdyby ktoś miał lokalny stos na starszej wersji, test katalogu padłby surowym błędem SQL zamiast czytelnym komunikatem.
- **Fix**: W `readCatalog` (lub na początku testu) sprawdź `server_version_num` i zgłoś czytelny błąd „katalog wymaga Postgres 17 lub nowszego”.
- **Decision**: FIXED via Fix now — `catalog.sql` zwraca `serverVersion` i pyta o `MAINTAIN` tylko od wersji 170000 (na starszej zapytanie nie kończy się już surowym błędem), a `readCatalog` w `support/catalog.ts` zgłasza czytelny błąd, gdy `serverVersion` jest niższa. Na Postgres 17 bez zmian w wyniku (test katalogu zielony).

## Triage summary

- Fixed: F1, F2, F3 (z korektą oczekiwania), F4, F5, F6, F7, F8 (8)
- Po poprawkach: `npm run lint`, `npx astro check` bez błędów; `npm test` 2925; `npm run test:access` 776 (było 766: +9 sond surowych adresów, +1 przypadek „tenth report”); po przebiegu brak wierszy `Access-`, kont `access-` i nasłuchu na porcie 4323; liczby wierszy autora bez zmian.
