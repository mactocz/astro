<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Vacation decision

- **Plan**: `context/changes/vacation-decision/plan.md`
- **Scope**: Phase 4 of 4
- **Reviewed phases**: 4
- **Date**: 2026-12-03
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

## Evidence

- Zakres: `git diff 639e10d 9140855` (dokumentacja, dwa komentarze w `scripts/smoke.mjs`, artefakty zmiany).
- Kryteria automatyczne uruchomione na `9140855`: `npm test` (2564), `npm run lint`, `npx astro check` (0 błędów),
  `npm run build`, `npm run smoke` na lokalnym stacku i preview (1636 PASS, 0 FAIL); CI na PR #30 zielone (`ci`,
  `smoke`).
- Kryteria ręczne: 4.5 i 4.6 potwierdził autor; 4.4 niewykonane i niezaznaczone; 4.7 zob. F2.
- Dwaj recenzenci tylko czytali. Bez ustaleń krytycznych i bez pominiętych pozycji planu; w dodanych wierszach nie
  znaleźli sekretów ani danych osobowych.
- Commity `a250e57`, `2b34c13`, `27c761c` i `9140855` nie są jeszcze w `master`: czekają w otwartym szkicu PR #30.

## Findings

### F1 — „Mediany mieszczą się w limicie” to nieprawda dla `/schedules`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Success Criteria
- **Location**: `context/deployment/deploy-plan.md:643`, opis PR #30
- **Detail**: Tabela nad zdaniem podaje dla `/schedules` medianę 11 ms (jedno żądanie), a limit to 10 ms. To samo zdanie
  agent wpisał do opisu PR #30 i podał w rozmowie. Lista grafików nie była zmieniana przez S-15.
- **Fix**: Napisać, że w limicie mieści się mediana łączna (5 ms) i mediany pięciu tras, a jedyne żądanie `/schedules`
  trwało 11 ms; poprawić też opis PR #30.
- **Decision**: FIXED (deploy-plan.md i opis PR #30)

### F2 — 4.7 zaznaczone, choć w pomiarze nie widać strony czekającego wniosku

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — wymaga decyzji: mierzyć na produkcji albo przyjąć lukę
- **Dimension**: Success Criteria
- **Location**: `context/changes/vacation-decision/plan.md:453`, `context/deployment/deploy-plan.md:631-647`
- **Detail**: Plan wymaga czasu CPU `/absences/<id>` czekającego wniosku, czyli strony z największą nową pracą. Log ma
  dwa żądania `/absences/<id>` i nie wiadomo, czy to ona. Są w nim same GET-y, więc przejście z 4.6 nie odbyło się pod
  `wrangler tail`, choć krok 5 checklisty to przewidywał. Nie zmierzono też zatwierdzonego grafiku (zmieniony w fazie 3,
  w kontrakcie pomiaru nie wymieniony).
- **Fix A ⭐ Recommended**: Zmierzyć bez rozstrzygania: pracownik składa wniosek od dziś lub później, planista pod
  `wrangler tail` otwiera około 10 razy stronę wniosku i zatwierdzony grafik, potem pracownik wycofuje wniosek.
  - Strength: spełnia plan bez SQL i bez śladu, bo czekający wniosek pracownik usuwa sam.
  - Tradeoff: kilka minut pracy autora na produkcji.
  - Confidence: HIGH — prawo usunięcia wynika z polityki `delete` pracownika.
  - Blind spot: bez przyszłej zmiany tej osoby w grafiku sekcja wpływu będzie pusta i pomiar zaniży czas.
- **Fix B**: Przyjąć lukę i dopisać ją w „Wynik” jako decyzję autora.
  - Strength: nic nie trzeba robić na produkcji.
  - Tradeoff: nie wiadomo, czy strona z przyciskami decyzji mieści się w limicie.
  - Confidence: MEDIUM — inne strony mieszczą się, ale ta liczy najwięcej.
  - Blind spot: czas dla długiego wniosku i wielu grafików.
- **Decision**: FIXED inaczej: autor wskazał drugi log (`tail-po2.json`). Agent odczytał z niego 10 żądań
  `GET /absences/<id>`, wszystkie `ok`, mediana 10,5 ms (ponad limit), najwięcej 36 ms, i zapisał to w
  `deploy-plan.md`. Zostaje: log nie pokazuje statusu mierzonego wniosku, strony zatwierdzonego grafiku i trasy
  decyzji nie zmierzono, a decyzji autora o przekroczeniu limitu nie ma.

### F3 — `CLAUDE.md`: wniosek po terminie rzekomo da się wycofać

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Plan Adherence
- **Location**: `CLAUDE.md:70`
- **Detail**: „a request whose days are over counts until it is decided or withdrawn”. Pracownik usuwa tylko wniosek,
  którego pierwszy dzień nie jest przed dzisiejszym (polityka `delete`, `canRemoveOwnAbsence`), a planistę zatrzymuje
  wyzwalacz. Takiego wniosku nikt w aplikacji nie usunie. Zdanie zmieniła faza 4.
- **Fix**: „counts until it is decided (nobody can remove it in the app any more)”.
- **Decision**: FIXED

### F4 — Opis wycofania wdrożenia pomija trzy skutki

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Safety & Quality
- **Location**: `context/deployment/deploy-plan.md:649-653`
- **Detail**: (a) Kod S-14 przy czekającym wniosku radzi dodać nieobecność ręcznie i potem usunąć wniosek; usunięcie się
  nie uda i zostaną dwa wpisy. (b) Rozstrzygnięte wnioski dostaną w nim formularz i przycisk usuwania, które kończą się
  błędem. (c) Blokada z S-14 obejmuje tylko czekające, więc po jej przywróceniu rozstrzygnięte da się usunąć albo
  przerobić, a odrzucony zmieniony na L4 pozostanie `rejected` i reguły go pominą.
- **Fix**: Dopisać te trzy skutki w „Wycofanie”.
- **Decision**: FIXED

### F5 — Po sprawdzeniu na produkcji mogły zostać szkic testowej wersji i log

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Safety & Quality
- **Location**: `context/deployment/deploy-plan.md:589-619`
- **Detail**: Krok 5 każe utworzyć szkic nowej wersji, a krok 6 nie każe go odrzucić. Żaden krok nie usuwa logu
  `tail-po.json` z `%TEMP%`, który zawiera dane żądań produkcyjnych. Czy szkic został, nie sprawdzono.
- **Fix**: Dopisać do kroku 6 „Odrzuć szkic wersji” i usunięcie logów; autor sprawdza szkic i usuwa plik.
- **Decision**: FIXED (kroki dopisane do checklisty; szkic testowy i logi na dysku ma jeszcze usunąć autor)

### F6 — „Wynik” bez PR, commitu scalenia i CI na `master`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Pattern Consistency
- **Location**: `context/deployment/deploy-plan.md:621`
- **Detail**: Sekcje S-13 i S-14 mają datę w nagłówku „Wynik” oraz PR, commit scalenia i informację o wersji Workera;
  S-15 nie ma żadnego z nich.
- **Fix**: „### Wynik (wdrożone 2026-12-03)” i wiersz: PR #29 scalony (`f0f4f69`), CI na `master` zielone (sprawdził
  agent), wersja Workera z logu `20691d38`.
- **Decision**: FIXED

### F7 — Nieprecyzyjne zdania w dokumentacji i jeden komentarz

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — oczywista, wąska poprawka
- **Dimension**: Plan Adherence
- **Location**: `CLAUDE.md`, `AGENTS.md`, `README.md`, `context/foundation/roadmap.md`, `scripts/smoke.mjs`
- **Detail**:
  - `CLAUDE.md:19`: spadek licznika po decyzji smoke sprawdza tylko po akceptacji, nie po odrzuceniu.
  - `README.md:230`, `AGENTS.md:24`: „nie da się zaakceptować” przy niesprawdzonym wpływie to tylko wyłączony przycisk;
    trasa i funkcja tego nie sprawdzają.
  - `README.md:230`: uwaga o nieudanym odczycie nieobecności stoi nad tygodniami, nie pod zmianą.
  - `AGENTS.md:25`, `CLAUDE.md:80`: żywe nieobecności zestawia z zatwierdzonym grafikiem nie tylko sekcja kolizji, także
    dopisek na „Mój grafik” i linki na liście nieobecności.
  - `README.md:204`: wpływ widać także przy zaakceptowanym wniosku, nie tylko czekającym.
  - `README.md:127`, `CLAUDE.md:71`: „no grant” — funkcja dostaje `execute`; chodzi o brak grantów na tabelach.
  - `context/foundation/roadmap.md:306`: pracownik wycofa tylko wniosek, który nie zaczyna się przed dniem dzisiejszym.
  - `scripts/smoke.mjs:13973`: komentarz mówi, że po tych krokach nie ma już asercji o stronach pracownika, a kroki
    dopisków czytają `/my-schedule` później.
- **Fix**: Poprawić te zdania, każde w swoim miejscu.
- **Decision**: FIXED
