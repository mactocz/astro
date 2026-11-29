# Employee own schedule Implementation Plan

## Overview

Wycinek S-11 (FR-014 w części o zmianach): pracownik z kontem loguje się i na telefonie widzi własne zmiany z zatwierdzonych grafików, bez żadnych cudzych danych. Dostarczamy jedną funkcję SQL do odczytu, czystą usługę z widokiem tygodni, stronę `/my-schedule` renderowaną na serwerze i przekierowanie pracownika na tę stronę po logowaniu i z adresu głównego.

## Current State Analysis

- Jedyna polityka RLS dla roli `employee` to odczyt własnego wiersza `employees` (`supabase/migrations/20261123100833_employee_accounts.sql:12-14`). `schedules`, składy, przypisania, `shifts`, `absences` i tabele zatwierdzenia są tylko dla planisty.
- Zatwierdzenie kopiuje nazwy i godziny zmian do `schedule_approval_shifts` oraz czas do `schedule_approvals.approved_at` (`supabase/migrations/20261127084657_schedule_approval.sql:87-117`). Przypisania nie są kopiowane: zapisem są żywe wiersze `schedule_assignments`, których po zatwierdzeniu żadna sesja nie zmieni.
- `schedule_approvals` ma zostać zamknięte dla pracownika, bo zamrożone uzasadnienia nazywają rodzaj nieobecności, także L4 (tamże, linie 83-86).
- Nic nie broni dwóch zatwierdzonych grafików na te same dni (`supabase/migrations/20261106120157_schedules.sql:6`), a pojęcie wersji pojawi się dopiero w S-12.
- `src/lib/services/access.ts` zna warstwy `public` i `any-role`; każda ścieżka spoza tabeli jest tylko dla planisty, a dopasowanie jest dokładne (parametry zapytania nie mają znaczenia).
- Po zalogowaniu każdy trafia na `/` (`src/pages/api/auth/signin.ts:19`), po ustawieniu hasła na `/dashboard` (`src/components/hooks/useSetPasswordForm.ts:80`). Pracownik nie ma stamtąd dokąd pójść.
- Gotowe klocki: `dayColumns`, `addDays`, `formatPeriod` (`src/lib/services/schedule.ts`), `formatShiftTimes`, `endsNextDay`, `shiftDurationMinutes`, `formatDuration` (`src/lib/services/shift.ts`), `findEmployeeIdByUserId` (`src/lib/employees.ts:127`), `assertExactCount` (`src/lib/postgrest.ts:18`), `ScheduleNotice.astro`, `PlannerLayout.astro` z `showBackLink={false}`.
- Jedyne „dziś” liczone w aplikacji jest w UTC (`src/pages/absences/index.astro:25`).

## Desired End State

Pracownik po zalogowaniu, po ustawieniu hasła i przy powrocie na adres główny z aktywną sesją ląduje na „Mój grafik”. Widzi karty tygodni z zatwierdzonych grafików, w których składzie jest: trwające i przyszłe domyślnie, wcześniejsze z ostatnich 12 miesięcy pod linkiem. Każda karta ma okres, datę i godzinę zatwierdzenia, siedem dni ze zmianami albo napisem „brak zmiany” i sumę godzin. Szkice, etykiety, inne osoby i wskazania reguł są dla pracownika niewidoczne, także przy wywołaniach z pominięciem aplikacji, a planista pracuje jak dotąd. Weryfikacja: testy jednostkowe, smoke (funkcja, strona, przekierowania) i sprawdzenie na telefonie na prawdziwym koncie pracownika.

### Key Discoveries:

- Funkcja `security definer` z `set search_path = ''` i sprawdzeniem roli to wzorzec obecny w projekcie (`20261123194030_employee_account_activation.sql:18-34`); `auth.uid()` i `current_app_role()` działają w niej na sesji wywołującego.
- Indeksy dla tego odczytu już są: `schedule_employees (employee_id)`, `schedule_assignments (schedule_id, employee_id)`, klucz główny migawki `(schedule_id, shift_id)`.
- `findEmployeeIdByUserId` na sesji pracownika działa dzięki polityce własnego wiersza, więc strona odróżni konto bez powiązania od braku grafików.
- Smoke zakłada, że każde logowanie kończy się na `/` (`scripts/smoke.mjs:359-364` i 7955-7963), a jego stałe daty grafików są już w przeszłości.

## What We're NOT Doing

- Nieobecności i wniosków pracownika: dochodzą w S-13 i S-14. Po tym wycinku FR-014 jest spełnione tylko w części o zmianach.
- Wersji grafiku ani ukrywania zastąpionych (S-12). Dwa zatwierdzone grafiki na te same dni pokazują się oba, z uwagą. Usunięcie pracownika z nowego grafiku na ten sam tydzień nie ukrywa mu starych zmian.
- Pokazywania szkiców, etykiety grafiku, współpracowników, obsady, normy etatu ani wskazań reguł.
- Nowych polityk RLS ani grantów na tabelach.
- Wyspy React, powiadomień, eksportu do kalendarza, trybu offline.
- Tłumaczenia angielskich ekranów szablonu (strona startowa, formularz logowania, „Dashboard”) ani zmiany `lang="en"`.

## Implementation Approach

Baza jako jedyna bramka danych: funkcja `public.my_schedule(p_since date)` oddaje wywołującemu tylko jego wiersze, więc pracownik nie dostaje żadnej nowej polityki (decyzja autora 2026-11-28; to trzecia funkcja `security definer` w projekcie). Nad nią czysta usługa składa wiersze w tygodnie i decyduje, co jest trwające, przeszłe i nakładające się, a strona tylko renderuje wynik. Kolejność faz: najpierw funkcja i dowód izolacji, potem logika, strona, a na końcu przekierowania.

Ustalone zasady widoku:

| Zagadnienie | Zasada |
| --- | --- |
| Które grafiki | zatwierdzone (status i rekord zatwierdzenia), w których składzie jest pracownik, także bez żadnej jego zmiany |
| Ostatni dzień tygodnia | `periodEnd`; o dzień później, gdy pracownik ma w ostatnim dniu zmianę kończącą się następnego dnia |
| Widok domyślny | ostatni dzień >= dziś (Europe/Warsaw); data początkowa rosnąco, potem nowsze zatwierdzenie pierwsze |
| `?past=1` | ostatni dzień < dziś i data początkowa >= dziś − 365; data początkowa malejąco, potem nowsze zatwierdzenie pierwsze |
| Nakładanie | inny grafik tego pracownika, którego 7 dni przecina 7 dni tego (także widoczny tylko w drugim widoku) |
| Suma godzin | czasy zmian pracownika w tym grafiku; nocna z ostatniego dnia liczy się w całości |

## Critical Implementation Details

- **Izolacja**: RLS nie chroni wnętrza funkcji `security definer`. Warunek roli `employee`, `employees.user_id = auth.uid()` i `status = 'approved'` muszą być w jej treści, a z `schedule_approvals` wolno brać wyłącznie `approved_at`.
- **Okno odczytu**: do oznaczenia nakładania trzeba czytać szerzej niż pokazywać: `p_since` to dziś − 14 dla widoku domyślnego i dziś − 372 dla `?past=1`.
- **Kolejność wdrożenia**: `npx supabase db push` przed `npx wrangler deploy`. Inaczej pracownik po zalogowaniu trafi na błąd.
- **Smoke**: nowe grafiki muszą mieć daty liczone od dnia uruchomienia i powstawać po wszystkich asercjach kolejności listy grafików (`scripts/smoke.mjs:8731-8759`), najlepiej tuż przed sprzątaniem. Nowe logowania liczą się do limitu `sign_in_sign_ups = 30` na 5 minut (`supabase/config.toml:205`).

## Phase 1: Odczyt w bazie

### Overview

Funkcja odczytu własnego grafiku i dowód na prawdziwych kontach, że oddaje tylko własne dane. Aplikacja się nie zmienia.

### Changes Required:

#### 1. Migracja

**File**: `supabase/migrations/20261128120000_my_schedule.sql` (nowy)

**Intent**: Dać pracownikowi jedyną drogę do jego zatwierdzonych zmian bez otwierania tabel.

**Contract**: bez nowych tabel, indeksów, polityk i grantów na tabelach. `revoke execute ... from public, anon` i `grant execute ... to authenticated`. Komentarz nagłówkowy mówi, dlaczego `security definer` i czego funkcja celowo nie oddaje. Sygnatura, od której zależą dalsze fazy:

```sql
create function public.my_schedule(p_since date)
returns table (
  schedule_id uuid, start_date date, approved_at timestamptz,
  day_offset smallint, shift_name text, start_minute smallint, end_minute smallint
)
language sql stable security definer set search_path = ''
```

- Grafiki: `status = 'approved'`, istnieje rekord w `schedule_approvals`, `start_date >= p_since`, w `schedule_employees` jest wiersz pracownika z `user_id = (select auth.uid())`.
- Wywołujący musi mieć `public.current_app_role() = 'employee'`. Planista, konto bez roli i konto bez powiązanego wiersza dostają zero wierszy, bez błędu.
- Jeden wiersz na każde własne przypisanie; gdy w grafiku nie ma żadnego, dokładnie jeden wiersz z `day_offset`, `shift_name`, `start_minute`, `end_minute` równymi `null`.
- Nazwa i godziny z `schedule_approval_shifts`, nigdy z `shifts`. Brak wiersza migawki daje `null` w nazwie i godzinach przy ustawionym `day_offset`.
- Bez `order by`: kolejność ustala aplikacja.

#### 2. Smoke funkcji

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić izolację przez PostgREST na kontach pracownika, planisty, bez roli i anonimowym.

**Contract**: nowa lista kroków po `...generationRouteSteps`, przed sprzątaniem. Dane tworzy planista (`save_schedule`, `approve_schedule`, jak w `approvalDatabaseSteps`), etykiety `Smoke-<runId>-my-*`, drugi pracownik i zmiana, na której pracuje tylko on. Powiązany `ownEmployee` oraz wiersz konta bez roli:

| Grafik | Początek | Stan | Powiązany pracownik |
| --- | --- | --- | --- |
| A | dziś − 2 | zatwierdzony | w składzie, zmiana w dniu 0 i nocna w dniu 2; obok niego drugi pracownik na „swojej” zmianie |
| B | jak A | zatwierdzony po A | w składzie, jedna zmiana |
| C | dziś + 14 | zatwierdzony | w składzie, bez zmian |
| D | dziś + 21 | szkic | w składzie, przypisany |
| E | dziś − 28 | zatwierdzony | w składzie, przypisany |
| F | dziś + 28 | zatwierdzony | poza składem |

Asercje: pracownik z `p_since` = dziś − 14 dostaje dokładnie wiersze A, B i C (C jako jeden wiersz z `null`), o dokładnie siedmiu kolumnach i bez cudzej zmiany; z wcześniejszym `p_since` także E; nigdy D ani F. Planista i konto bez roli (którego wiersz jest w składzie A) dostają pustą listę, anonim odmowę (`anonymousFunctionDenied`). Pracownik, będący już w składach, nadal czyta pustą listę z `schedules`, `schedule_staffing`, `schedule_employees`, `schedule_assignments`, `schedule_summaries`, `shifts`, `absences`, `schedule_approvals`, `schedule_approval_shifts` i `schedule_approval_employees`.

Pułapki istniejącego skryptu:

- `approvalInputs`, `approveArgs` i `approvalHours` mają stałe id i datę (`scripts/smoke.mjs:5305-5335`), więc nowe grafiki potrzebują własnego buildera `p_inputs` i `p_workload`. `p_violations`, `p_confirmed_keys` i `p_inputs.absences` mogą być puste (jedyne nieobecności tych dwóch osób są w 2090 roku).
- `ownEmployee` ma od kroku `scripts/smoke.mjs:8312-8321` imię „Smoke-Renamed”. Builder musi podać żywą nazwę, inaczej `approve_schedule` odpowie PT412.
- `p_since` nie ma wartości domyślnej, więc każde wywołanie `my_schedule`, także anonima, musi je podać. Bez niego PostgREST odpowie 404 (PGRST202) zamiast odmowy.

### Success Criteria:

#### Automated Verification:

- Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local`
- `npm run smoke` przechodzi z nowymi krokami funkcji (lokalny stack i preview)
- `npm run lint` przechodzi

#### Manual Verification:

- Przegląd SQL: filtr po `auth.uid()`, roli `employee` i statusie `approved`; z `schedule_approvals` tylko `approved_at`

**Implementation Note**: przed pracą na lokalnej bazie sprawdź, że `.env` i `.dev.vars` w tym katalogu wskazują lokalny stack, nie projekt w chmurze; nie wykonuj `db reset` bez zgody. Po fazie zatrzymaj się na potwierdzenie.

---

## Phase 2: Logika widoku

### Overview

Czysta usługa, która z płaskich wierszy robi to, co zobaczy pracownik, i moduł odczytu. Z testami; stron jeszcze nie ma.

### Changes Required:

#### 1. Typy

**File**: `src/types.ts`

**Intent**: Nazwać wiersz funkcji i widok tygodnia.

**Contract**: `MyScheduleRow` (siedem pól funkcji w camelCase, cztery ostatnie mogą być `null`); `MyScheduleWeek { scheduleId; startDate; approvedAt; lastDate; overlaps; totalMinutes; days }`, gdzie `days` ma zawsze siedem pozycji `{ date; label; shifts: { name; times; endsNextDay }[] }`.

#### 2. Usługa

**File**: `src/lib/services/my-schedule.ts` (nowy)

**Intent**: Zamknąć wszystkie zasady widoku w czystych funkcjach.

**Contract**: bez `astro:*` i bez czasu lokalnego.

- `warsawDate(instant: Date): string` — `YYYY-MM-DD` w Europe/Warsaw.
- `formatApprovedAt(approvedAt: string): string` — `dd.mm.rrrr, GG:MM` w Europe/Warsaw.
- `myScheduleSince(today, view: "current" | "past"): string` — dziś − 14 albo dziś − 372.
- `buildMyWeeks(rows): MyScheduleWeek[]` — grupowanie po `scheduleId`, dni z `dayColumns`, zmiany w dniu według początku, końca i nazwy; nieznana zmiana to „(niedostępne)” bez godzin i poza sumą; `lastDate`, `overlaps` i `totalMinutes` według tabeli z „Implementation Approach”.
- `selectWeeks(weeks, today, view)` — filtr i kolejność z tej tabeli, remis po `scheduleId`.
- Wynik nie zależy od kolejności wejścia; wejście tylko czytane.

#### 3. Odczyt

**File**: `src/lib/my-schedule.ts` (nowy)

**Intent**: Jedyne miejsce, które zna nazwę funkcji i jej kolumny.

**Contract**: `listMySchedule(supabase, since): Promise<MyScheduleRow[]>` przez `rpc("my_schedule", { p_since: since }, { count: "exact" })`; rzuca przy błędzie bazy, odpowiedzi krótszej niż licznik (`assertExactCount`) i odpowiedzi sięgającej 1000 wierszy, jak `src/lib/absences.ts:131-143`.

#### 4. Testy

**File**: `src/lib/services/my-schedule.test.ts`, `src/lib/my-schedule.test.ts` (nowe)

**Intent**: Dowieść granic dat, nakładania i powtarzalności.

**Contract**: siedem dni od dowolnego dnia tygodnia; tydzień bez zmian; dwie zmiany jednego dnia; nocna w ostatnim dniu przesuwa `lastDate` i liczy się w sumie; granica trwający/przeszły dla `lastDate` równego dziś i wczoraj; granica 365 dni; nakładanie pełne, o jeden dzień i sąsiednie tygodnie (bez nakładania); partner nakładania spoza widoku; kolejność przy tym samym okresie; `warsawDate` i `formatApprovedAt` tuż po północy zimą i latem; nieznana zmiana; `expectDeterministic`; moduł odczytu na udawanym kliencie (mapowanie, błąd, ucięta odpowiedź), jak `src/lib/absences.test.ts:41-62`.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym nowe testy usługi i odczytu
- `npm run lint` przechodzi
- `npx astro check` przechodzi

---

## Phase 3: Strona „Mój grafik”

### Overview

Pracownik może otworzyć `/my-schedule` i zobaczyć swoje zmiany na telefonie. Logowanie jeszcze się nie zmienia; wejście przez link na `/dashboard`.

### Changes Required:

#### 1. Dostęp

**File**: `src/lib/services/access.ts`, `src/lib/services/access.test.ts`

**Intent**: Otworzyć nową ścieżkę dla zalogowanych z rolą.

**Contract**: `"/my-schedule": "any-role"` i eksport `EMPLOYEE_HOME = "/my-schedule"`; `decideAccess` bez zmian. Testy: macierz ról, końcowy ukośnik, ścieżki podobne (`/my-schedules`, `/my-schedule/x`) tylko dla planisty.

#### 2. Strona

**File**: `src/pages/my-schedule.astro` (nowy)

**Intent**: Pokazać tygodnie pracownika w układzie na telefon, renderowane na serwerze.

**Contract**: `PlannerLayout` z `showBackLink={false}`, tytuł i `h1` „Mój grafik”, `Cache-Control: no-store`, bez wyspy React, `ScheduleNotice approved`. Widok wybiera `?past=1`. „Dziś” to `warsawDate(new Date())`.

- Rola inna niż `employee`: tylko komunikat „To jest strona pracownika. Grafiki znajdziesz w panelu planisty.” z linkiem do `/planner`; funkcja nie jest wołana.
- Brak powiązanego wiersza (`findEmployeeIdByUserId`): „Twoje konto nie jest powiązane z pracownikiem. Skontaktuj się z planistą.”
- Karta tygodnia: `section` z `data-schedule-start`; nagłówek `formatPeriod`, „Zatwierdzony dd.mm.rrrr, GG:MM”; lista siedmiu `li` z `data-day`, etykietą dnia („pon. 02.11”), zmianami „Nazwa GG:MM–GG:MM” (z dopiskiem „następnego dnia”) albo „brak zmiany”; stopka „Razem: …” (`formatDuration`). Bez poziomego przewijania przy 360 px, długie nazwy się łamią.
- Uwaga przy nakładaniu: „Te dni obejmuje też inny zatwierdzony grafik (w całości lub w części). Jeśli się różnią, zapytaj planistę, który obowiązuje.”
- Linki „Pokaż wcześniejsze” (`/my-schedule?past=1`) i „Wróć do bieżących”.
- Puste: „Nie masz bieżących ani przyszłych zatwierdzonych grafików.” / „Nie masz wcześniejszych zatwierdzonych grafików z ostatnich 12 miesięcy.”

#### 3. Link na Dashboard

**File**: `src/pages/dashboard.astro`

**Intent**: Dać pracownikowi wejście z ekranu, na który już umie trafić.

**Contract**: dla roli `employee` link „Mój grafik” do `EMPLOYEE_HOME`.

#### 4. Smoke strony

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić HTML wobec danych z fazy 1.

**Contract**: po krokach funkcji. Pracownik: 200, `no-store`; karty w kolejności B, A, C (przy tym samym początku nowsze zatwierdzenie, czyli B, jest pierwsze); uwaga o nakładaniu na A i B, nie na C; siedem dni; dokładne nazwy, godziny, „następnego dnia”, „brak zmiany” i „Razem: …”; brak cudzej zmiany, nazwiska drugiej osoby, dokładnych tekstów etykiet (nazwy zmian i pracowników mają ten sam prefiks `Smoke-<runId>`, więc sam prefiks niczego nie dowodzi), okresów D i F oraz `astro-island`. `?past=1`: E, bez A. Planista: 200 z komunikatem, bez kart. Konto bez roli: 403; anonim: 401. Przed powiązaniem wiersza (obok kroków z linii 6627-6688) pracownik widzi komunikat o braku powiązania.

#### 5. Potwierdzenie zatwierdzenia

**File**: `src/components/schedules/ApprovalSection.tsx`

**Intent**: Powiedzieć planiście, że zatwierdzenie pokazuje grafik pracownikom i nie da się go cofnąć.

**Contract**: w akapicie potwierdzenia (`role="alert"`), po obecnym zdaniu o ostateczności: „Pracownicy z kontem zobaczą swoje zmiany z tego grafiku.” Początek akapitu zostaje bez zmian, bo smoke go szuka (`scripts/smoke.mjs:5804`).

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym nowe przypadki dostępu
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z krokami strony

#### Manual Verification:

- Przy szerokości 360 px strona jest czytelna: bez poziomego przewijania, długie nazwy się łamią, dni i godziny widać od razu
- Na zaproszonym w aplikacji koncie pracownika (lokalnie) widać tylko jego zmiany z zatwierdzonych grafików, a drugie konto widzi swoje
- Planista na `/my-schedule` widzi komunikat o stronie pracownika
- Potwierdzenie zatwierdzenia mówi, że pracownicy z kontem zobaczą swoje zmiany

**Implementation Note**: po fazie zatrzymaj się na potwierdzenie ręcznych sprawdzeń.

---

## Phase 4: Logowanie, dokumentacja i wdrożenie

### Overview

Pracownik ląduje na swoim grafiku bez dodatkowych kliknięć; dokumentacja i wdrożenie.

### Changes Required:

#### 1. Strona startowa roli

**File**: `src/lib/services/access.ts`, `src/lib/services/access.test.ts`

**Intent**: Jedno miejsce decyduje, dokąd trafia rola.

**Contract**: `homePath(role: Role | null, fallback: string): string` — `EMPLOYEE_HOME` dla `employee`, inaczej `fallback`.

#### 2. Przekierowania

**File**: `src/pages/api/auth/signin.ts`, `src/pages/api/auth/set-password.ts`, `src/components/hooks/useSetPasswordForm.ts`, `src/pages/index.astro`, `src/pages/access-denied.astro`

**Intent**: Pracownik po logowaniu, po ustawieniu hasła i przy powrocie na adres główny trafia na „Mój grafik”; planista, anonim i konto bez roli bez zmian.

**Contract**: rola wyłącznie z `app_metadata.role` użytkownika zwróconego przez Auth (`parseRole`). Logowanie: 302 na `homePath(role, "/")`. Ustawienie hasła: odpowiedź 200 `{ ok: true, home }`, `home = homePath(role, "/dashboard")`. Hook idzie na `home` tylko, gdy to `EMPLOYEE_HOME`, w każdym innym przypadku (także nieczytelnej odpowiedzi) na `/dashboard`; nadal przez `replace`. `/`: zalogowany pracownik (`Astro.locals.role`) dostaje przekierowanie na `EMPLOYEE_HOME`, pozostali widzą stronę jak dotąd. „Brak dostępu”: dla roli `employee` link „Mój grafik” do `EMPLOYEE_HOME`.

#### 3. Smoke przekierowań

**File**: `scripts/smoke.mjs`

**Intent**: Przypiąć nowe cele.

**Contract**: helper `signIn` oczekuje `/my-schedule` dla konta pracownika i `/` dla pozostałych (także po sfałszowaniu `user_metadata`); logowanie zaproszonego po resecie oczekuje `/my-schedule`; kroki ustawienia hasła zaproszonego sprawdzają `home`. Pracownik na `/` dostaje 302 na `/my-schedule`, anonim (`scripts/smoke.mjs:6540`) i planista 200; strona „Brak dostępu” pracownika ma link „Mój grafik”.

#### 4. Dokumentacja

**File**: `CLAUDE.md`, `README.md`, `context/deployment/deploy-plan.md`

**Intent**: Opisać nowy widok i poprawić zdania, które przestają być prawdziwe.

**Contract**: `CLAUDE.md`: akapit o S-11 (strona, funkcja, dostęp, przekierowania, smoke); trzecia funkcja `security definer`; pracownik nie dostał polityki na `absences` (zdanie „until S-13 and S-11” zostaje przy S-13); z `schedule_approvals` pracownik widzi przez funkcję tylko czas zatwierdzenia. `README.md`: trasa `/my-schedule`, migracja `*_my_schedule.sql` i smoke. `deploy-plan.md`: sekcja S-11 z przeglądem zatwierdzonych grafików, kolejnością `db push` przed `deploy` i sprawdzeniem na koncie pracownika.

#### 5. Wdrożenie

**Intent**: Udostępnić widok pracownikom tak, żeby nie zaczęli od danych testowych.

**Contract**: wykonuje autor; agent niczego na produkcji nie czyta ani nie zmienia. Smoke nigdy przeciw produkcji.

1. Przed `db push` i wdrożeniem: poniższe zapytanie tylko do odczytu w SQL Editor projektu w chmurze. Zatwierdzonego grafiku aplikacja nie usunie, a osoba zaproszona później też go zobaczy, więc przejrzeć trzeba wszystkie, nie tylko te z kontami. O usunięciu testowych decyduje autor (`delete from public.schedules where id = '<id>'` w SQL Editor, nieodwracalne; kaskada usuwa obsadę, skład, przypisania, rekord zatwierdzenia i migawki). Wynik trafia do `deploy-plan.md`.
2. `npx supabase db push`, potem `npx wrangler deploy`; czas CPU strony z `wrangler tail` zapisany w `deploy-plan.md`.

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

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym przypadki `homePath`
- `npm run lint` i `npx astro check` przechodzą
- `npm run build` przechodzi
- `npm run smoke` przechodzi z nowymi celami przekierowań

#### Manual Verification:

- Na telefonie: link z zaproszenia, ustawienie hasła, od razu „Mój grafik”; po wylogowaniu i zalogowaniu to samo; planista ląduje jak dotąd
- Pracownik z aktywną sesją, otwierając adres główny, trafia od razu na „Mój grafik”
- Przed wdrożeniem autor przejrzał zatwierdzone grafiki na produkcji i zdecydował, które testowe usunąć
- Po `db push` i wdrożeniu pracownik na produkcji widzi swój grafik na telefonie, a czas CPU strony jest zapisany

**Uwaga po wdrożeniu (2026-11-29)**: czas CPU strony nie był mierzony; autor zamknął punkt o produkcji bez pomiaru. Zapis w `context/deployment/deploy-plan.md`, sekcja S-11.

---

## Testing Strategy

### Unit Tests:

- `my-schedule` (usługa): granice dat, noc na końcu tygodnia, nakładanie, kolejność, suma, strefa czasowa, powtarzalność
- `my-schedule` (odczyt): mapowanie i odmowa niepełnej odpowiedzi
- `access`: nowa ścieżka i `homePath`

### Integration Tests:

- smoke: funkcja `my_schedule` dla czterech rodzajów wywołujących, brak odczytu tabel, HTML strony w obu widokach, przekierowania

### Manual Testing Steps:

1. Zaproś pracownika, ułóż i zatwierdź grafik z jego zmianami (w tym nocną w ostatnim dniu) oraz z drugą osobą.
2. Ustaw hasło z linku na telefonie i sprawdź, że widać tylko własne zmiany.
3. Zatwierdź drugi grafik na ten sam tydzień i sprawdź uwagę o nakładaniu.
4. Zmień godziny zmiany w słowniku i sprawdź, że widok się nie zmienił.
5. Zamknij kartę bez wylogowania, otwórz adres główny i sprawdź, że pojawia się „Mój grafik”.

## Performance Considerations

Strona to jeden odczyt własnego wiersza i jedno wywołanie funkcji, bez wyspy React, co mieści się w ograniczeniu 10 ms CPU planu Workers Free lepiej niż strony planisty. Widok domyślny czyta kilka tygodni, `?past=1` najwyżej rok.

## Migration Notes

Migracja jest addytywna: jedna funkcja, bez zmian danych. Wycofanie: wdrożyć poprzednią wersję Workera; funkcja może zostać (bez aplikacji oddaje pracownikowi tylko jego dane) albo zostać usunięta nową migracją. Wdrożenie pokazuje pracownikom także grafiki zatwierdzone wcześniej, w tym testowe, stąd przegląd przed wdrożeniem (faza 4).

## References

- Roadmapa: `context/foundation/roadmap.md` (S-11); PRD: `context/foundation/prd.md` (FR-014, NFR o telefonie i własnych danych)
- Wzorzec funkcji: `supabase/migrations/20261123194030_employee_account_activation.sql`
- Migawka zatwierdzenia: `supabase/migrations/20261127084657_schedule_approval.sql:83-136`
- Odczyt z licznikiem: `src/lib/absences.ts:131-143`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Odczyt w bazie

#### Automated

- [x] 1.1 Migracja stosuje się na lokalnym stacku: `npx supabase migration up --local` — e7691ee
- [x] 1.2 `npm run smoke` przechodzi z nowymi krokami funkcji (lokalny stack i preview) — e7691ee
- [x] 1.3 `npm run lint` przechodzi — e7691ee

#### Manual

- [x] 1.4 Przegląd SQL: filtr po `auth.uid()`, roli `employee` i statusie `approved`; z `schedule_approvals` tylko `approved_at` — e7691ee

### Phase 2: Logika widoku

#### Automated

- [x] 2.1 `npm test` przechodzi, w tym nowe testy usługi i odczytu — 6a92d35
- [x] 2.2 `npm run lint` przechodzi — 6a92d35
- [x] 2.3 `npx astro check` przechodzi — 6a92d35

### Phase 3: Strona „Mój grafik”

#### Automated

- [x] 3.1 `npm test` przechodzi, w tym nowe przypadki dostępu — 198a54f
- [x] 3.2 `npm run lint` i `npx astro check` przechodzą — 198a54f
- [x] 3.3 `npm run build` przechodzi — 198a54f
- [x] 3.4 `npm run smoke` przechodzi z krokami strony — 198a54f

#### Manual

- [x] 3.5 Przy szerokości 360 px strona jest czytelna: bez poziomego przewijania, długie nazwy się łamią, dni i godziny widać od razu — 198a54f
- [x] 3.6 Na zaproszonym w aplikacji koncie pracownika (lokalnie) widać tylko jego zmiany z zatwierdzonych grafików, a drugie konto widzi swoje — 198a54f
- [x] 3.7 Planista na `/my-schedule` widzi komunikat o stronie pracownika — 198a54f
- [x] 3.8 Potwierdzenie zatwierdzenia mówi, że pracownicy z kontem zobaczą swoje zmiany — 198a54f

### Phase 4: Logowanie, dokumentacja i wdrożenie

#### Automated

- [x] 4.1 `npm test` przechodzi, w tym przypadki `homePath` — 13ad424
- [x] 4.2 `npm run lint` i `npx astro check` przechodzą — 13ad424
- [x] 4.3 `npm run build` przechodzi — 13ad424
- [x] 4.4 `npm run smoke` przechodzi z nowymi celami przekierowań — 13ad424

#### Manual

- [x] 4.5 Na telefonie: link z zaproszenia, ustawienie hasła, od razu „Mój grafik”; po wylogowaniu i zalogowaniu to samo; planista ląduje jak dotąd — eb6ac1f
- [x] 4.7 Pracownik z aktywną sesją, otwierając adres główny, trafia od razu na „Mój grafik” — eb6ac1f
- [x] 4.8 Przed wdrożeniem autor przejrzał zatwierdzone grafiki na produkcji i zdecydował, które testowe usunąć — eb6ac1f
- [x] 4.6 Po `db push` i wdrożeniu pracownik na produkcji widzi swój grafik na telefonie, a czas CPU strony jest zapisany — eb6ac1f
