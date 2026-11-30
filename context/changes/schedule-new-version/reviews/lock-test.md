# Test współbieżności funkcji wersji (Faza 1, kroki 1.5 i 1.7)

2026-11-30, lokalny stos Supabase, migracja `20261129120000_schedule_versions.sql`. Sesja A (`psql` w kontenerze bazy)
wykonywała instrukcję i trzymała transakcję otwartą przez `pg_sleep(6)`; sesja B startowała, gdy A już spała. Obie
działały jako `authenticated` z rolą planisty w `request.jwt.claims`. Dane testowe `Smoke-lock-S12` usunięte po teście
(0 wierszy). Skrypt był w katalogu tymczasowym zadania.

| Krok | Sesja A | Sesja B w tym czasie | Wynik B |
| --- | --- | --- | --- |
| 1.5 | `create_schedule_version` z zatwierdzonej wersji 1 | to samo wywołanie | czekała 5,8 s, potem `PT409` „A draft version exists already”, w `DETAIL` `id` szkicu z sesji A; w serii jeden szkic (wersja 2) |
| 1.7 | `approve_schedule` szkicu wersji 2 | `discard_schedule_version` tego szkicu | czekała 5,8 s, potem `PT423` „Schedule is approved”; wersje 1 i 2 zatwierdzone, każda z rekordem zatwierdzenia i obsadą |

Nie sprawdzone: zakleszczenie zależy od przeplotu, więc o jego braku rozstrzyga kolejność blokad (wiersze serii w
kolejności `id`, obsada przed składem), nie ten przebieg.

## Telefon (krok 4.5)

Przed wdrożeniem krok 4.5 dało się sprawdzić tylko lokalnie (serwer podglądu działa na `localhost`, a kodu nie ma na
produkcji), więc odhaczenie nie dowodzi sprawdzenia na telefonie. Należy ono do kroku 4 sekcji S-12 w
`context/deployment/deploy-plan.md` (krok 4.8 planu).
