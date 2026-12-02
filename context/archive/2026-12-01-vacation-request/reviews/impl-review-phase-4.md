<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Vacation request (S-14), Faza 4

- **Plan**: context/changes/vacation-request/plan.md
- **Scope**: Phase 4 of 4
- **Reviewed phases**: 4
- **Date**: 2026-12-02
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Evidence

- Zgodność z kontraktem fazy (osobny agent, tylko do odczytu): punkty dokumentacji MATCH; zapis wdrożenia częściowo (F1). Dodatki (pytania do S-15, uwaga w `AGENTS.md`, oznaczone zalecenie w `deploy-plan.md`) są nieszkodliwe i znane.
- Prawdziwość dokumentów (osobny agent, tylko do odczytu): twierdzenia o migracji, kodach tras, tekstach i widokach zgodne z kodem; kolejność wdrożenia i wycofanie poprawne; w dodanych liniach brak kluczy, adresów e-mail, adresów projektów i identyfikatorów.
- Kryteria automatyczne na `9a6c655` (kod identyczny ze scalonym `master`): `npm test` 2441/2441, `npm run lint`, `npx astro check` (0 błędów), `npm run build`, `npm run smoke` 1484 kroki bez błędów; CI zielone na PR #27 i na `master` (`9c336be`).
- Punkty ręczne 4.4–4.6 potwierdził autor (odpowiedzi w sesji z 2026-12-02); wynik jest w `deploy-plan.md`. Produkcji nikt poza autorem nie sprawdzał.

## Findings

### F1 — Czas CPU nie jest zapisany osobno dla zmienionych stron

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: context/deployment/deploy-plan.md:542-549, plan.md Faza 4 (kontrakt wdrożenia i kryterium 4.6)
- **Detail**: Plan prosi o czas CPU `/planner`, `/absences` i `/my-absences`. Zapisano tylko łączne p50 9,66 ms i p99 38,33 ms, bez tras i liczby żądań, więc kryterium „czas CPU zmienionych stron” nie jest wykazane dla żadnej z nich; 4.6 opiera się na przyjęciu autora. Zalecenie pomiaru przy S-15 jest tylko w `deploy-plan.md`, nie w niewiadomych S-15 w roadmapie, więc może zginąć.
- **Fix A ⭐ Recommended**: Dopisać do niewiadomych S-15 w roadmapie pomiar czasu CPU osobno dla `/planner` i `/absences`.
  - Strength: Luka jest już jawnie opisana; dzięki wpisowi trafi do planowania S-15.
  - Tradeoff: Do tego czasu nie wiadomo, które trasy są blisko limitu.
  - Confidence: HIGH — `/10x-plan` czyta niewiadome wycinka.
  - Blind spot: Gdyby przed S-15 pojawił się `exceededCpu`, pomiar będzie potrzebny od razu.
- **Fix B**: Zmierzyć teraz na produkcji i dopisać liczby dla tras.
  - Strength: Domyka kontrakt i kryterium 4.6.
  - Tradeoff: Wymaga Twojego `wrangler tail` na produkcji przy terminie 2026-12-06.
  - Confidence: MEDIUM — przy małym ruchu liczby mogą być mało reprezentatywne.
  - Blind spot: Nie wiadomo, ile żądań da się zebrać.
- **Decision**: FIXED (Fixed via Fix A)

### F2 — Kilka zdań w dokumentach jest niedokładnych, jedno pomija warunek

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: README.md:125, :206, :223, :225; CLAUDE.md:65, :68; AGENTS.md:22
- **Detail**: `README.md:125` mówi, że pracownik usuwa wniosek, „dopóki czeka”, bez warunku, że nie zaczął się przed dziś (polityka go wymaga, `:225` mówi to poprawnie). `README.md:206` „409 for a waiting leave request” (zapis bez zmiany przechodzi), `:223` zdanie o przejęciu obejmuje teraz też wnioski, których zmienić nie można, `:225` „lists them all” pomija limit 500. `CLAUDE.md:65` podaje tylko „Zgłoś mimo to” (dla wniosku „Złóż mimo to”), `:68` „In the rules it is any requested absence” można odczytać odwrotnie. `AGENTS.md:22` nie mówi, że wniosku nie da się edytować.
- **Fix**: Poprawić te siedem miejsc.
- **Decision**: FIXED (Fix now)

### F3 — Opis smoke w CLAUDE.md nie nadąża za nowymi krokami

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: CLAUDE.md:18
- **Detail**: Brak czterech reguł dopisanych po przeglądzie faz 1–3 (cudzy wniosek, odrzucony urlop, mieszana wstawka, `requested` innego rodzaju w limicie zgłoszeń). „A decided leave taking a place in neither” sprawdzane jest tylko dla urlopu zatwierdzonego.
- **Fix**: Dopisać cztery reguły i zmienić „decided” na „approved” w tym zdaniu.
- **Decision**: FIXED (Fix now)

### F4 — Zapis wdrożenia w deploy-plan.md można doprecyzować

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/deployment/deploy-plan.md, sekcja S-14 („Wynik” i „Wycofanie”)
- **Detail**: „CI na `master` zielone” nie ma źródła (agent sprawdził to w GitHub Actions, autor tego nie podawał). Lista rzeczy niepotwierdzonych pomija widok na telefonie, status „Wnioskowana” i spadek licznika. „Wycofanie” nie mówi, że starszy kod pokaże przy wniosku formularz, którego zapis ze zmianą skończy się ogólnym błędem, bo wyzwalacz zostaje.
- **Fix**: Dopisać źródło przy CI, uzupełnić listę niepotwierdzonych rzeczy i jedno zdanie o wycofaniu.
- **Decision**: FIXED (Fix now)
