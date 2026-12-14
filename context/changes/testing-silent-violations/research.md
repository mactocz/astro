---
date: 2026-12-11T12:28:06+01:00
researcher: Claude Code
git_commit: c47d16fb8ec20c2d9fe495e64e9ee54d7a47415f
branch: master
repository: mactocz/astro
topic: "Naruszenie nie znika po cichu: testy reguł i odczytów (etap 2 planu testów, ryzyka #2 i #3)"
tags: [research, testing, vitest, rules, approval, supabase-reads, absences, vacation-impact]
status: complete
last_updated: 2026-12-11
last_updated_by: Claude Code
last_updated_note: "Dopisane decyzje autora w czterech otwartych sprawach (zmiany dzielone, H1, H2, zakres etapu)"
---

# Research: Naruszenie nie znika po cichu (etap 2, ryzyka #2 i #3)

**Date**: 2026-12-11T12:28:06+01:00
**Researcher**: Claude Code
**Git Commit**: c47d16fb8ec20c2d9fe495e64e9ee54d7a47415f
**Branch**: master (kod produktu bez zmian lokalnych; niezatwierdzone są `context/foundation/test-plan.md` i folder tej zmiany)
**Repository**: mactocz/astro

## Research Question

Etap 2 z `context/foundation/test-plan.md` (§2, §3):

- **#2** – czy przypadki z `work-time-rules.md` i US-01 dają właściwe wskazanie i wagę, a krytyczne blokuje zatwierdzenie. Do zakwestionowania: „setki zielonych testów oznaczają poprawne reguły”.
- **#3** – czy po nieudanym lub niepełnym odczycie użytkownik widzi „nie sprawdzono” albo błąd, a nieodwracalna akcja jest zablokowana.

## Summary

1. **Arytmetyka reguł jest dobrze pokryta, ryzyko #2 siedzi w sklejeniu reguł z zatwierdzeniem.** Trasy `POST /api/schedules/[id]/approve` nie importuje żaden plik `*.test.ts`. Po usunięciu z niej nieobecności (`approve.ts:32`) przechodzi 2727 z 2727 testów, a trasa uruchomiona z atrapą bazy **zatwierdza zmianę w dniu zatwierdzonego urlopu** (200 zamiast 409). Baza reguł nie liczy, więc tego nie zatrzyma.
2. **Siedem celowo zepsutych wersji kodu przeszło wszystkie testy jednostkowe** (tabela niżej). Cztery z nich w plikach, które testy importują.
3. **Ryzyko #3: w przejrzanych odczytach nie znaleziono ścieżki, w której zwykły błąd PostgREST daje pustą listę albo „OK”.** Zostały luki przy obcięciu bez dokładnego licznika i dwie cechy bramki „Zaakceptuj” przy wniosku urlopowym: obcięty wpływ na grafik jej nie blokuje, a nieudany blokuje tylko w interfejsie.
4. **Najtańsza warstwa istnieje i została sprawdzona:** Vitest z prawdziwym `supabase-js`, podstawionym `fetch` i wywołanym handlerem trasy. Nie obejmuje stron `.astro`.
5. **Cztery sprawy rozstrzygnął autor 2026-12-11** (sekcja „Decyzje autora”). Etap 2 obejmuje testy tras i modułów.

## Metoda

Trzy przeszukiwania tylko do odczytu (reguły kontra testy; inwentaryzacja odczytów; warstwa testów i historia), potem kontrola rozstrzygających miejsc w kodzie i dwa eksperymenty:

- **Mutanty:** tymczasowa konfiguracja Vitest w `node_modules/.cache/` podmieniała jedną linię źródła w pamięci. Przebieg bazowy: 33 pliki, 2727 testów, zielone. Kontrola pozytywna (`DAILY_REST_MINUTES` 660→659): 12 testów czerwonych.
- **Spike integracyjny:** jednorazowy test wywołujący `POST` z `approve.ts`.

Pliki tymczasowe usunięto; `npm test` po sprzątaniu: 33 pliki, 2727 testów, zielone. **Pułapka dla planu:** Vitest 5 zapisał zmutowany moduł w `node_modules/.vitest-cache` i podawał go w kolejnych przebiegach. Sprawdzanie „czy test się czerwieni” przez transformację wymaga `test.fsModuleCache: false`.

## Detailed Findings

### Ryzyko #2: mutanty

| Zepsucie                                                 | Plik                                         | Wynik testów                       | Co przepuściłoby w produkcie                                                                                                                     |
| -------------------------------------------------------- | -------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trasa nie przekazuje nieobecności do reguł               | `src/pages/api/schedules/[id]/approve.ts:32` | przeżył (żaden test nie importuje) | zatwierdzenie zmiany na urlopie lub L4 (potwierdzone spike’em: 200)                                                                              |
| `decideApproval` pomija krytyczne `absence`              | `src/lib/services/approval.ts:59`            | przeżył                            | jak wyżej                                                                                                                                        |
| `decideApproval` pomija ostrzeżenie `absence_requested`  | `src/lib/services/approval.ts:63`            | przeżył                            | zatwierdzenie bez potwierdzenia i bez zapisu ostrzeżenia w rekordzie                                                                             |
| Granica okna doby: `<` → `<=`                            | `src/lib/services/rules.ts:379`              | przeżył                            | przy zmianach 12 h o tej samej porze dzień po dniu co drugie naruszenie 8 h znika z listy (wniosek z kodu; zatwierdzenie nadal blokuje pierwsze) |
| Przerwa tygodniowa liczona od końca zmiany zagnieżdżonej | `src/lib/services/rules.ts:464`              | przeżył                            | mały skutek: nakładanie i tak jest krytyczne (`daily_rest`)                                                                                      |
| Brak kontroli licznika przy przypisaniach                | `src/lib/assignments.ts:98`                  | przeżył (żaden test nie importuje) | ryzyko #3: obcięta lista oceniona jak pełna                                                                                                      |
| Brak kontroli licznika przy zmianach                     | `src/lib/shifts.ts:57`                       | przeżył (żaden test nie importuje) | ryzyko #3: jak wyżej                                                                                                                             |

Przypadek „kolejna grupa” w `rules.test.ts:578-589` używa odstępu trzech dni, więc nie przypina granicy 24 h.

Niesprawdzone uruchomieniem, z samej lektury: usunięcie `absences` z `summarizeWorkload` w `approve.ts:52` zapisałoby w niezmiennym rekordzie zatwierdzenia normę bez pomniejszenia (parametr jest opcjonalny).

### Ryzyko #2: przypadki z dokumentów

**Pokryte, wartości wyprowadzalne z dokumentu** (`src/lib/services/`):

| Przypadek                                                                               | Test                                                                         |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 11 h: 659/660/661; przykłady 22:00→06:00 i 22:00→09:00                                  | `rules.test.ts:288-337`                                                      |
| 8 h: 479/480/481; doba 24 h od startu zmiany                                            | `rules.test.ts:431-494`                                                      |
| 48 h: 2880/2881; noc z siódmego dnia                                                    | `rules.test.ts:603-644`                                                      |
| 35 h: 2099/2100/2101; 24 h: 1439/1440/1441                                              | `rules.test.ts:685-705`                                                      |
| Święta (14, w tym ruchome; 24.12 od 2025; niedziela i sobota)                           | `calendar.test.ts`, `work-hours.test.ts`, `rules.test.ts:1052-1075`          |
| US-01: nieobecność zatwierdzona/wniosek/odrzucona, krawędzie o minutę, dzień po grafiku | `rules.test.ts:1162-1397`                                                    |
| D4 i D7 (ułamki etatu, dni usprawiedliwione, dolne 0)                                   | `rules.test.ts:933-956, 1497-1671`; `work-hours.test.ts`; `workload.test.ts` |

**Braki jednostkowe:**

- Wiersze 1/2 etatu z tabeli wymiaru (88/84/88 h) i przykłady D7 dla 1/2 etatu (8 h, 4 h).
- Przykład D7 z 10–13.11 w tym dokładnym zakresie jest tylko w smoke.
- Tabelę 176/168/176 h w `calendar.test.ts:309-340` liczy funkcja `monthNormHours` napisana w teście, nie kod produktu. Produkt nie ma normy miesięcznej (zapisana decyzja, niżej).

**Zatwierdzenie przez trasę** (`scripts/smoke.mjs`): odmowa `critical_violations` jest sprawdzona na jednym przypadku, długim dniu (`smoke.mjs:6164`); potwierdzenie ostrzeżeń – na brakach obsady. W liniach 5873–6690 (fixture’y tras zatwierdzania i generowania) słowo `absence` nie występuje, więc żadne zatwierdzenie przez trasę nie ma nieobecności. Przypadek krytyczny w `approval.test.ts:42` to `daily_rest`.

### Ryzyko #2: od wskazania do odmowy

1. `approve.ts:25-32`: odczyt (`readShownSchedule`, `src/lib/shown-schedule.ts:21-41`) i `safeEvaluate`.
2. `approve.ts:33-43`: `decideApproval` (`approval.ts:55-69`).
3. `approve.ts:45-54`: `approve_schedule`. Funkcja porównuje dane (`supabase/migrations/20261127084657_schedule_approval.sql:323-425`, `PT412`) i odrzuca podane wskazanie o wadze innej niż `warning` (`:427-436`), ale **reguł nie liczy**. Pusta lista przechodzi. To przyjęte ryzyko (`CLAUDE.md`, „Accepted risks of the approval”).

Wniosek: przed krytycznym naruszeniem chroni wyłącznie trasa. Jej testy dają największy sygnał w tym etapie.

### Ryzyko #2: świadome różnice między kodem a dokumentem

Test ma brać oczekiwanie z dokumentu **po** uwzględnieniu tych decyzji (`ARCH` = `context/archive/2026-11-25-live-rule-violations/`):

| Różnica                                                                                          | Gdzie zapisana                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Przekroczenie normy tygodniowej to ostrzeżenie, choć PRD mówi o krytycznym przekroczeniu limitów | `ARCH/plan.md:31`; `CLAUDE.md`                    |
| Brak miesięcznego okresu rozliczeniowego (D2); tydzień = 7 dni grafiku                           | `ARCH/plan.md:32, 43`; `work-time-rules.md:90-91` |
| 48 h krytyczne w każdym tygodniu, choć art. 131 mówi „przeciętnie”                               | `ARCH/plan.md:56`                                 |
| Przerwa na końcu i początku grafiku liczona jako jedna                                           | `ARCH/reviews/impl-review.md:32-40`; `CLAUDE.md`  |
| „Przejście na inną zmianę” = inna godzina startu                                                 | `ARCH/plan.md:34`                                 |
| Sąsiednie grafiki nieczytane                                                                     | `test-plan.md` §7                                 |
| Noc zmiany czasu                                                                                 | `test-plan.md` §2 (nierozstrzygnięte)             |

**Zapisana po badaniu jako D8 (`work-time-rules.md`):** kod żąda 11 h przerwy między **każdą parą kolejnych zmian** (`rules.ts:331-365`), a art. 132 § 1 mówi o 11 h „w każdej dobie” (`work-time-rules.md:40`). Zmiana dzielona 06:00–10:00 i 14:00–18:00 daje krytyczne, choć po 18:00 zostaje 12 h w tej samej dobie. Decyzja z S-04 mówiła, że „podzielony dzień pozostaje możliwy” i oceni go S-05 (`context/archive/2026-11-24-manual-shift-assignment/plan-brief.md:27`). To odczytanie cytatu, nie opinia prawna; kod jest tu surowszy.

### Ryzyko #3: odczyty zasilające werdykt

„Licznik” = `count: "exact"` porównany z liczbą wierszy (`src/lib/postgrest.ts:18-27`; brak licznika też jest błędem). Lokalnie `max_rows = 1000` (`supabase/config.toml:18`); wartość hostowana nieznana.

| Werdykt                          | Odczyt                                         | Błąd lub obcięcie                                                          | Co widzi użytkownik                                   | Akcja                                        |
| -------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------- |
| Szkic obsadzania                 | `assign.astro:104-111`                         | licznik na przypisaniach, nieobecnościach, zmianach, pracownikach; wyjątek | cała strona błędu                                     | zablokowana                                  |
| Zatwierdzenie                    | `approve.ts:91-105`, `shown-schedule.ts:26-31` | jak wyżej; 500                                                             | wynik „niepewny”, przeładowanie                       | zablokowana; baza dodatkowo porównuje zbiory |
| Generator (zapis)                | `generated.ts`, `shown-schedule.ts`            | jak wyżej; 500                                                             | „nie wiadomo”                                         | nic nie zapisane; baza zbiorów nie porównuje |
| Kolizje zatwierdzonego grafiku   | `assign.astro:77-97`                           | `catch` → `null`                                                           | „Nie udało się sprawdzić…”                            | brak                                         |
| Kolizje na liście nieobecności   | `absences/index.astro:84-111`                  | `null` przy błędzie, >15 kandydatach, obciętej liście                      | „Nie udało się sprawdzić…”                            | brak                                         |
| Liczba wniosków                  | `absences.ts:164-177`                          | brak licznika to błąd                                                      | „Nie udało się sprawdzić…”                            | brak                                         |
| Wpływ urlopu                     | `vacation-impact.ts:102-176`                   | licznik tylko na przypisaniach i nieobecnościach                           | błąd: „nie sprawdzono”; >30: „sprawdzono pierwsze 30” | patrz H1, H2                                 |
| Mój grafik                       | `my-schedule.ts:33-43`                         | licznik i próg 1000                                                        | strona błędu                                          | brak                                         |
| Nakładanie własnych nieobecności | `api/my-absences/index.ts:70-97`               | licznik; 500                                                               | błąd zapisu                                           | nic nie zapisane                             |

Reguły, które się wywrócą, dają osobny stan, nie pustą listę (`safe-evaluate.ts:17-23`), a trasa odpowiada 503 `rules_unavailable` (`approve.ts:36-37`).

**Luki:**

- **H1. Obcięty wpływ urlopu nie blokuje akceptacji.** Przy ponad 30 grafikach z tą osobą w oknie „Zaakceptuj” działa (`LeaveDecision.tsx:48, 74-76`; `absences/[id].astro:187-192`). Zamierzone (`context/archive/2026-12-02-vacation-decision/plan.md:210`), ale sprzeczne z kryterium etapu „niepełny odczyt blokuje nieodwracalną akcję”.
- **H2. Blokada akceptacji istnieje tylko w interfejsie.** `api/absences/[id]/decision.ts:12-47` nie czyta wpływu, więc test trasy tej ochrony nie dowiedzie. Nieaktualna strona akceptuje ze starą liczbą kolizji.
- **H3. Odczyty bez kontroli kompletności** (skutek tylko przy niskim hostowanym `max_rows`):
  - osadzone komórki i skład w `getSchedule` (`schedules.ts:20-21, 158-167`): częściowa siatka bez uwagi; zatwierdzenie odmawia (`PT412`), ale formularz edycji pokazałby i zapisał część;
  - `listSchedules` (`schedules.ts:134-152`): `limit(101)` bez licznika, przy `max_rows` ≤ 100 kandydaci kolizji znikają bez noty;
  - `schedule_summaries` we wpływie urlopu (`vacation-impact.ts:128-135`): przy `max_rows` ≤ 30 grafiki wypadają bez noty, a akceptacja działa;
  - `listScheduleVersions` (`schedules.ts:225-233`): bez licznika i limitu;
  - `count ?? 0` w `absences.ts:155` i `assignments.ts:120`: brak licznika uchodzi za komplet.

**Pokrycie:** testy modułów z błędem i obcięciem mają `absences.test.ts`, `my-schedule.test.ts` i `vacation-impact.test.ts`. Bez bezpośrednich testów są `assignments.ts`, `shifts.ts`, `employees.ts`, `approvals.ts`, `schedules.ts`, `shown-schedule.ts` i handlery tras. Gałęzie „nie sprawdzono” na stronach nie mają testu pozytywnego; smoke sprawdza tylko ich brak na zdrowych danych (np. `smoke.mjs:10972`) i samą stronę `/500` (`smoke.mjs:11231-11234`).

### Warstwa testów dla #3 (sprawdzona)

Spike: 4 z 4 testów zielone – kontrola pozytywna (200 i wywołanie `rpc/approve_schedule`), zmiana na urlopie (409), błąd odczytu nieobecności (500, bez `rpc`), obcięta odpowiedź (500, bez `rpc`). Z mutantem „bez nieobecności” test urlopowy się czerwieni.

Co jest potrzebne:

- `createClient(url, key, { auth: { persistSession: false }, global: { fetch } })`; atrapa rozdziela po ścieżce (`/rest/v1/<tabela>`, `/rest/v1/rpc/<funkcja>`).
- Nagłówek `content-range: 0-N/total` (pusta lista: `*/0`), bo moduły żądają dokładnego licznika. Obcięcie = mniej wierszy niż `total`.
- Handler wywołany jako `POST({ request, locals: { supabase }, params })`; `basis` policzony prawdziwym `approvalBasis`.
- Plik testu poza `src/pages/`.
- Wstrzykiwać **500**: `postgrest-js` ponawia GET i HEAD przy 503, 520 i błędach sieci, z narastającą przerwą.
- Kontrola pozytywna obowiązkowa, inaczej „nie wywołano `rpc`” może być prawdą z innego powodu.

Dowodzi: serwer nie zatwierdza i nie zapisuje po nieudanym lub wykrywalnie obciętym odczycie, a werdykt trasy zgadza się z regułami; działa w CI bez bazy. Nie dowodzi: zachowania prawdziwego PostgREST, hostowanego `max_rows`, `PT412`, RLS ani tego, co widzi użytkownik.

Strony `.astro` (gałęzie „nie sprawdzono”) wymagają czegoś innego:

- **Rozszerzone proxy + e2e.** `scripts/failing-supabase-proxy.mjs:46-52` psuje wszystkie `/rest/v1/*`, więc dziś daje tylko stronę 500. Trzeba by wyboru ścieżki i trybu obcięcia. `scripts/e2e-server.mjs:50-53` sam zapisuje `dist/server/.dev.vars`, więc aplikację można skierować na proxy, rozdzielając jej adres od adresu pomocników testów.
- **Albo przeniesienie bloków `try/catch` do `src/lib/`** i testy jednostkowe: taniej, ale zmienia kod produktu i nie dowodzi, że strona pokaże notę.

Astro Container API jest w zainstalowanej wersji, lecz jego zgodności z pulą workerd i adapterem Cloudflare nie sprawdzono.

## Code References

- `src/pages/api/schedules/[id]/approve.ts:23-67` – jedyne miejsce, gdzie serwer składa dane do werdyktu o zatwierdzeniu
- `src/lib/shown-schedule.ts:21-41` – odczyty wspólne dla zatwierdzania i generatora
- `src/lib/services/approval.ts:55-69` – `decideApproval`
- `src/lib/services/rules.ts:331-412, 451-479` – odpoczynek dobowy, godziny w dobie, przerwy tygodniowe
- `src/lib/postgrest.ts:18-27` – `assertExactCount`
- `src/lib/vacation-impact.ts:102-176`, `src/components/absences/LeaveDecision.tsx:48` – wpływ urlopu i bramka akceptacji
- `scripts/failing-supabase-proxy.mjs:42-85` – obecny sposób psucia bazy

## Architecture Insights

- Wzorzec „nie sprawdzono ≠ pusto” jest w projekcie ustalony: `safeEvaluate`, `assertExactCount`, `null` zamiast `[]` w gałęziach stron.
- Reguły są czyste i dobrze testowane; składanie danych w trasach i frontmatterze `.astro` nie jest testowane jednostkowo.
- Pola `absences` w `RuleInput` i `WorkloadInput` są opcjonalne, więc ich pominięcie nie łamie typów ani lintu.

## Historical Context (from prior changes)

- `context/archive/2026-11-25-live-rule-violations/reviews/impl-review.md:101-109` – wyjątek reguł nie może dać „Brak wskazań”; naprawione `safeEvaluate`.
- `context/archive/2026-11-26-absence-entry/reviews/impl-review.md:66-78` – cicha utrata kolizji przy niższym hostowanym `max_rows`; naprawione dokładnym licznikiem.
- `context/archive/2026-11-27-schedule-generation/reviews/impl-review.md:41-49` – test blokady `weekly_hours` przechodził po usunięciu reguły; ten sam typ słabości co mutanty wyżej.
- `context/archive/2026-11-27-schedule-generation/reviews/plan-review.md:26-34` – od 1000 przypisań strona obsadzania się nie otwiera; ryzyko przyjęte.
- `context/archive/2026-11-30-employee-absence-report/reviews/impl-review.md:57-74` – przekroczenia CPU `catch` nie złapie; pominięte.
- `context/archive/2026-12-02-vacation-decision/reviews/impl-review.md:53-61` – smoke nie obejmuje obcięcia ani błędu odczytu.
- `context/archive/2026-12-07-testing-grid-consistency/research.md:92` – proxy w obecnej postaci nie nadaje się do częściowej awarii.

## Related Research

- `context/archive/2026-12-07-testing-grid-consistency/research.md` – etap 1 (spójność siatki z bazą)

## Decyzje autora (2026-12-11)

1. **Zmiany dzielone:** nie ma ich. Zachowanie zostaje, zapisane jako D8 w `work-time-rules.md`: przerwa między każdą parą kolejnych zmian ma co najmniej 11 h. Dla testów: 06:00–10:00 i 14:00–18:00 oraz dwie zmiany stykające się dają krytyczne `daily_rest`.
2. **H1:** obcięty wpływ urlopu (limit 30) nie blokuje „Zaakceptuj”; wyjątek w §7 planu testów.
3. **H2:** blokada w interfejsie wystarczy; wyjątek w §7 planu testów. Kodu produktu nie zmieniamy.
4. **Zakres etapu:** zacząć od testów tras i modułów. Gałęzie „nie sprawdzono” na stronach `.astro` (rozbudowa proxy, e2e) nie wchodzą w ten zakres.

## Open Questions

**H3 pozostaje otwarte:** odczyty bez kontroli kompletności nie są ani naprawione, ani przyjęte jako ryzyko. Utwardzenie to zmiana kodu produktu, poza testami tras i modułów.

Niezweryfikowane fakty:

- `max_rows` hostowanego projektu; od niego zależy realność H3.
- Czy `max_rows` obcina także zasoby osadzone (H3, `getSchedule`) – nie sprawdzono na żywej bazie.
- „Niezgodność” w US-01 (`prd.md:59`) nie ma definicji, więc nie przypisano jej testu.
- `smoke.mjs`, `absence.test.ts`, `workload.test.ts` i `generator.test.ts` czytano fragmentami; któryś „brak” może mieć pośrednie pokrycie. Nie dotyczy to mutantów, które sprawdzono uruchomieniem testów jednostkowych (smoke nie uruchamiano).
