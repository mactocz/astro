# Naruszenie nie znika po cichu — Plan Brief

> Full plan: `context/changes/testing-silent-violations/plan.md`
> Research: `context/changes/testing-silent-violations/research.md`

## What & Why

Etap 2 planu testów. Chcemy, żeby testy padały, gdy naruszenie reguł czasu pracy przestanie blokować zatwierdzenie (ryzyko #2) albo gdy nieudany lub obcięty odczyt z bazy zacznie wyglądać jak „nic nie ma” (ryzyko #3).

## Starting Point

Silnik reguł jest dobrze przetestowany, ale tras, które z niego korzystają, nie importuje żaden test. Można usunąć nieobecności z trasy zatwierdzania i wszystkie 2727 testów przejdzie, a zmiana w dniu urlopu zostanie zatwierdzona.

## Desired End State

Każda z 8 reguł ma scenariusz przez trasę zatwierdzania, a zepsuty odczyt kończy się błędem bez zapisu w zatwierdzaniu, generatorze i zgłoszeniu nieobecności. Dla użytkownika nic się nie zmienia.

## Key Decisions Made

| Decision                        | Choice                                          | Why (1 sentence)                                     | Source   |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------------- | -------- |
| Warstwa testów                  | Vitest, prawdziwy `supabase-js`, atrapa `fetch` | Działa bez bazy i w CI, sprawdzona próbnym testem.   | Research |
| Zmiany dzielone i stykające się | krytyczne `daily_rest` (D8)                     | Zespół nie stosuje zmian dzielonych.                 | Research |
| Obcięty wpływ urlopu (limit 30) | nie blokuje akceptacji                          | Przyjęty wyjątek w §7.                               | Research |
| Blokada akceptacji              | wystarczy w przeglądarce                        | Przyjęty wyjątek w §7.                               | Research |
| Zakres                          | testy tras i modułów, bez stron `.astro`        | Autor chce zacząć od tańszej warstwy.                | Research |
| Odczyty bez licznika (H3)       | zostają otwarte                                 | Utwardzenie to zmiana kodu produktu.                 | Research |
| Test czerwony na obecnym kodzie | stop i pytanie do autora                        | Nie dopasowujemy po cichu ani kodu, ani oczekiwania. | Plan     |
| Dowód, że test działa           | czerwień po celowym zepsuciu linii              | Sam zielony test niczego tu nie dowodził.            | Plan     |

## Scope

**In scope:**

- Przypadki D7, D8 i dwie granice silnika reguł.
- Wspólna atrapa PostgREST.
- Testy tras: zatwierdzanie, generator, własne nieobecności.
- Testy modułów `approvals`, `schedules`, `assignments`.
- Cookbook w §6 planu testów i zdanie w `CLAUDE.md`.

**Out of scope:**

- Zmiany w kodzie produktu i migracje.
- Strony `.astro`, proxy, e2e, smoke, hooki React.
- RLS i macierz dostępu (etap 3).
- Miesięczna norma, której produkt nie liczy.

## Architecture / Approach

Atrapa w `src/lib/testing/` podstawia `fetch` prawdziwemu klientowi i umie zepsuć wybrany odczyt na trzy sposoby: błąd, mniej wierszy niż licznik, brak licznika. Testy w `src/lib/route-tests/` wywołują handlery tras i sprawdzają status oraz to, czy poszedł zapis. Oczekiwania pochodzą z PRD, reguł czasu pracy i zapisanych decyzji.

## Phases at a Glance

| Phase                                 | What it delivers                                | Key risk                                                    |
| ------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| 1. Reguły na granicach i z dokumentów | D7, D8, granica 24 h, zmiana zagnieżdżona       | Przypadek, który nie rozróżnia zepsutej wersji od poprawnej |
| 2. Atrapa i trasa zatwierdzania       | werdykt dla 8 reguł, rekord, zepsute odczyty    | Atrapa niezgodna z PostgREST daje fałszywą zieleń           |
| 3. Pozostałe trasy i moduły           | generator, własne nieobecności, moduły odczytów | Powielanie tego, co już pokrywa faza 2                      |
| 4. Cookbook i zamknięcie              | §6, status etapu, `CLAUDE.md`                   | Przepis zbyt ogólny, żeby go użyć                           |

**Prerequisites:** brak; testy nie potrzebują Supabase ani Dockera.
**Estimated effort:** około 2 sesji, 4 fazy.

## Open Risks & Assumptions

- Atrapa nie dowodzi zachowania prawdziwego PostgREST ani hostowanego `max_rows`; ten ostatni jest nieznany.
- Luki H3 pozostają: po tym etapie odczyty bez licznika nadal mogą po cichu zgubić dane.

## Success Criteria (Summary)

- Usunięcie nieobecności z trasy zatwierdzania wywraca testy.
- Zepsuty odczyt w trzech objętych trasach nie kończy się zapisem i testy to pokazują.
- CI jest zielone, a §6 mówi, jak dopisać kolejny test.
