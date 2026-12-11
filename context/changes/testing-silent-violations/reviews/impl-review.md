<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Naruszenie nie znika po cichu

- **Plan**: context/changes/testing-silent-violations/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-11
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Dowody dla kryteriów (na `35e3c37`): `npm test` 39 plików i 2809 testów, `npm run lint`, `npx astro check` i `prettier --check` testplanu bez błędów; w `src`, `supabase` i `scripts` zmienione są tylko testy i `src/lib/testing/`; 11 prób czerwieni z planu powtórzonych na końcowym kodzie, wszystkie czerwone. CI na PR #38 zielone, także po commicie zamykającym. 4.3 potwierdził autor.

## Findings

### F1 — Brak licznika w prawdziwej formie PostgREST uchodzi za komplet

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/testing/fake-supabase.ts:57-64; src/lib/postgrest.ts:18-27; src/lib/absences.ts:173
- **Detail**: Atrapa modeluje `no_count` brakiem nagłówka `content-range`. PostgREST bez licznika odpowiada `0-N/*` (potwierdzone na lokalnym stacku: `Content-Range: 0-0/*`). `supabase-js` czyta to jako `NaN` (`parseInt("*")`), a `assertExactCount` odrzuca tylko `null`. Gdy atrapa wysyła `/*`, cztery testy `no_count` czerwienieją: trasa zatwierdzania odpowiada 200. Luka w produkcie jest sprzed tej gałęzi; testy sugerują ochronę, której dla tej formy nie ma. Aplikacja zawsze prosi o `count=exact`, więc wyzwolić to może tylko serwer lub pośrednik ignorujący `Prefer`.
- **Fix A ⭐ Recommended**: W `assertExactCount` odrzucać licznik, który nie jest liczbą całkowitą, tak samo w `countPendingRequests`; atrapa dla `no_count` wysyła `0-N/*`.
  - Strength: zamyka przepuszczanie w jednym miejscu, z którego korzystają odczyty z licznikiem; istniejące testy sprawdzą wtedy prawdziwą formę.
  - Tradeoff: pierwsza zmiana kodu produktu w etapie „tylko testy”, którą plan wyklucza.
  - Confidence: HIGH — zaobserwowane na PostgREST i próbą na atrapie.
  - Blind spot: nie wiadomo, czy jakikolwiek pośrednik przed hostowaną bazą mógłby zgubić `Prefer`.
- **Fix B**: Tylko dokumentacja: dopisać przy H3 w §6.6 i poprawić komentarz `no_count` w atrapie.
  - Strength: trzyma zakres „bez zmian w produkcie”.
  - Tradeoff: znana luka zostaje, a nazwa testu nadal obiecuje więcej, niż daje.
  - Confidence: HIGH — sama edycja tekstu.
  - Blind spot: jak w Fix A.
- **Decision**: FIXED (Fix A; autor zgodził się na zmianę kodu produktu). Z wierną atrapą 13 testów było czerwonych przed poprawką, po niej 2810 zielonych.

### F2 — Atrapa gubi query string, więc testy nie widzą, o które wiersze prosi kod

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/testing/fake-supabase.ts:36-42, 116-119
- **Detail**: Pięć zepsuć przeszło wszystkie 2809 testów (sprawdzone uruchomieniem): `DELETE` wygenerowanych bez `.eq("source", ...)` (usunąłby też ręczne wpisy); ten sam `delete` bez `count`; odczyt nakładań tylko dla pierwszego dnia zgłoszenia; pracownik szukany po `id` zamiast `user_id`; okno nieobecności tras zwężone do jednego dnia. Ignorowanie filtrów było w kontrakcie planu. Smoke łapie dwa pierwsze (`scripts/smoke.mjs:6664-6665`). Zwężone okno tras skończyłoby się odmową `schedule_changed`, a nie cichym zatwierdzeniem; zwężony odczyt nakładań zapisałby zgłoszenie bez pytania.
- **Fix A ⭐ Recommended**: Zapisywać parametry zapytania w `SentRequest`, asertować je w tych miejscach i dodać `DELETE` z licznikiem 2.
  - Strength: zamyka pięć sprawdzonych dziur kilkunastoma liniami testów.
  - Tradeoff: asercje na składni PostgREST wiążą testy z kształtem zapytania.
  - Confidence: HIGH — każda dziura ma gotową próbę czerwieni.
  - Blind spot: czy smoke łapie trzy pozostałe zepsucia, nie sprawdzono uruchomieniem.
- **Fix B**: Dopisać w §6.2, w „Czego to nie dowodzi”, że atrapa nie sprawdza filtrów.
  - Strength: bez zmian w testach.
  - Tradeoff: dziury zostają.
  - Confidence: HIGH — sama edycja tekstu.
  - Blind spot: jak w Fix A.
- **Decision**: FIXED (Fix A: `queryOf` w atrapie i asercje filtrów). Pięć zepsuć, które przeszły, po poprawce się czerwieni.

### F3 — Przepis §6.2 jest w dwóch miejscach nieprecyzyjny

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md §6.2
- **Detail**: Ostrzeżenie przy próbie czerwieni mówi o „niezapisanych zmianach”, a `git checkout -- <plik>` kasuje zmiany niezaindeksowane. Przepis nie mówi też, kiedy użyć starszego ręcznego klienta, który zapisuje filtry (`src/lib/absences.test.ts`), a kiedy `fakeSupabase`.
- **Fix**: Poprawić słowo na „niezaindeksowanych” i dodać zdanie o wyborze atrapy.
- **Decision**: FIXED

### F4 — Dwie drobne różnice atrapy względem prawdziwej bazy

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/testing/fake-supabase.ts:57-73
- **Detail**: Błąd na `HEAD` ma w atrapie treść z `code`, a prawdziwy `HEAD` treści nie ma. Zapis bez `rows` daje `data: null` także po `.select()`, gdzie baza dałaby `[]`. Obecnych testów to nie psuje.
- **Fix**: Dopisać obie różnice w komentarzu atrapy.
- **Decision**: FIXED (komentarz w nagłówku atrapy)
