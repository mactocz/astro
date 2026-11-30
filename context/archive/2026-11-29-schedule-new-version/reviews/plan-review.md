<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Schedule new version Implementation Plan

- **Plan**: `context/changes/schedule-new-version/plan.md`
- **Mode**: Deep
- **Date**: 2026-11-29
- **Verdict**: REVISE
- **Verdict after fixes**: SOUND (triage 2026-11-29: wszystkie cztery ustalenia poprawione w planie)
- **Findings**: 1 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | FAIL |
| Plan Completeness | WARNING |

## Grounding

19/19 istniejących ścieżek ✓, 5/5 nowych plików jeszcze nie ma ✓, symbole ✓, brief↔plan ✓. Weryfikacja w kodzie (sub-agent): obecny kod działa na nowym schemacie, istniejące kroki smoke psują się tylko tam, gdzie plan to przewiduje, a nowe trasy są domyślnie tylko dla planisty.

## Findings

### F1 — Odrzucenie może usunąć właśnie zatwierdzoną wersję

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Blind Spots
- **Location**: Phase 1 — migracja (`discard_schedule_version`)
- **Detail**: Plan każe sprawdzić status i usunąć wiersz, ale nie każe go najpierw zablokować (o blokadzie mówi tylko przy tworzeniu). Gdy `approve_schedule` jeszcze trwa, zwykły `select` widzi szkic, `delete` czeka na blokadę, a po commicie usuwa już zatwierdzony wiersz, bo warunek `id = …` nadal pasuje. Funkcja jest `security definer`, więc RLS nie pomoże. Zatwierdzona wersja znika razem z rekordem i migawką, nieodwracalnie. Wystarczą dwie karty przeglądarki.
- **Fix**: Pierwszy odczyt to `select ... for update`, kontrole dopiero po nim. Usuwać jawnie: obsada, skład, wiersz grafiku (kolejność jak w `save_schedule`, bez zakleszczeń). Nowy krok ręczny 1.7: zatwierdzanie i odrzucanie tego samego szkicu na dwóch połączeniach daje `PT423`.
- **Decision**: FIXED

### F2 — Nowa wersja po cichu przenosi zmiany słownika zmian

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — rzeczywisty kompromis; warto pomyśleć przed decyzją
- **Dimension**: Blind Spots
- **Location**: Phase 3 — panel stanu „szkic 2+”
- **Detail**: `approve_schedule` zapisuje do migawki bieżące nazwy i godziny zmian (`supabase/migrations/20261127084657_schedule_approval.sql:472-477`). Jeśli po zatwierdzeniu wersji 1 ktoś zmienił „Rano” z 06:00–14:00 na 07:00–15:00, to po poprawce jednego dnia w wersji 2 wszyscy zobaczą nowe godziny na cały tydzień. Tekst panelu mówi tylko, że mogą się różnić wskazania. FR-013 (`context/foundation/prd.md:104`) wymaga, żeby edycja zmiany nie zmieniała po cichu zatwierdzonych grafików.
- **Fix A ⭐ Recommended**: Panel szkicu wymienia zmiany, których nazwa lub godziny różnią się od migawki obowiązującej wersji, i mówi, że pracownicy zobaczą nowe.
  - Strength: Planista widzi skutek przed zatwierdzeniem; migawkę zwraca już `getApproval` (`src/lib/approvals.ts:70-119`).
  - Tradeoff: Czysta funkcja, dodatkowy odczyt i krok smoke przy terminie za tydzień; wyjątek od „nie porównujemy wersji”.
  - Confidence: HIGH — dane i wzorzec są na miejscu.
  - Blind spot: Zmian etatu (wpływają tylko na normy) nie pokazujemy.
- **Fix B**: Dłuższy stały tekst panelu: godziny i nazwy zmian pochodzą z dzisiejszego słownika i te zobaczą pracownicy.
  - Strength: Jedno zdanie, zero logiki.
  - Tradeoff: Zawsze takie samo, więc łatwo je pominąć; nie wiadomo, czy coś się zmieniło.
  - Confidence: HIGH — trywialne.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A)

### F3 — Fikstura smoke nie da stanów wymaganych w fazach 3 i 4

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Plan Completeness
- **Location**: Phase 1, 3 i 4 — smoke
- **Detail**: Faza 1 kończy jedyną opisaną serię wersją 3 z `own` w składzie, a faza 4 chce kart „usunięty” i „zmieniony” jednocześnie, faza 3 zaś czterech stanów panelu. Niezależny grafik na te same dni doda dopisek o nakładaniu. Brak wymogu, by tygodnie nie kolidowały z fiksturą „my” (dziś −28, −2, +14, +28), i planu logowań: planista i pracownik są po niej wylogowani, a do limitu 30 logowań na 5 minut zostaje ok. 10. Nie zapisano też, że istniejące asercje wymagają jednego `h1` i osobnego akapitu z komunikatem na zablokowanej stronie edycji.
- **Fix**: Tabela fikstury w fazie 1: seria „usunięty” od dziś + 42 z niezależnym grafikiem `own` na te same dni (obie karty bez dopisku), seria „zmieniony” od dziś + 56, stany szkicu tworzone i odrzucane w krokach stron, po jednej sesji planisty i pracownika. W fazie 3 dopisać oba warunki HTML.
- **Decision**: FIXED

### F4 — Z obowiązującej wersji nie ma drogi do starszych

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — szybka decyzja; poprawka oczywista i wąska
- **Dimension**: Blind Spots
- **Location**: Phase 3 — tabela stanów panelu
- **Detail**: Panel prowadzi ze starej wersji i ze szkicu do obowiązującej, ale nie z obowiązującej wstecz. Zostaje lista, a tam dwa grafiki bez etykiet na ten sam tydzień są nierozróżnialne: nie wiadomo, który „Zastąpiony” należy do której „Wersji 2”.
- **Fix**: Dla obowiązującej wersji 2+ dodać link „Zobacz wersję N−1”.
- **Decision**: FIXED
