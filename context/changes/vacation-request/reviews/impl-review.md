<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Vacation request (S-14)

- **Plan**: context/changes/vacation-request/plan.md
- **Scope**: Full plan, ukończone fazy (1–3 z 4; w fazie 4 czekają punkty produkcyjne 4.4–4.6)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-02
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 6 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | WARNING |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Evidence

- Przegląd odchyleń (osobny agent, tylko do odczytu): wszystkie zaplanowane elementy faz 1–3 MATCH, bez braków i bez naruszeń „What We're NOT Doing”; teksty interfejsu z planu dokładnie co do znaku.
- Przegląd bezpieczeństwa i jakości (osobny agent, tylko do odczytu): migracja wytrzymała każdą próbę obejścia (zapis `status` i `reported_by`, upsert, wstawka wielu wierszy, kolejność wyzwalaczy, polityka usuwania, inne ścieżki zapisu); bez wycieków adresów e-mail; `no-store` na stronach z danymi; budżet podzapytań `/absences` około 36 z 50 w najgorszym razie.
- Kryteria automatyczne na HEAD `de3459d`: `supabase migration up --local` (nic do nałożenia), `npm test` 2441/2441, `npm run lint`, `npx astro check` (0 błędów), `npm run build`, `npm run smoke` 1471 kroków, 0 błędów.
- Punkty ręczne 1.6, 2.5, 2.6, 3.5, 3.6 są zaznaczone na podstawie potwierdzeń autora w sesji z 2026-12-01 (nie ma dla nich śladu w diffie, bo to obserwacje interfejsu). Punkty 4.4–4.6 czekają na wdrożenie.
- CI na PR #27 (draft) zielone dla commitu `6bfd369`.

## Findings

### F1 — Smoke nie sprawdza części granic przepisanych polityk

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/smoke.mjs:8587-8595, :8951, :8153, :1423
- **Detail**: Polityka usuwania została przepisana, ale żaden krok nie próbuje usunąć przez pracownika cudzego wniosku z `reported_by = employee` (jedyny cudzy cel, `noRoleAbsenceId`, odpada już na `reported_by`). Usunięcie z polityki klauzuli własności `employee_id in (...)` przeszłoby cały smoke; chroniłaby wtedy tylko polityka odczytu. Brakuje też kroków dla: wstawki wielu wierszy mieszającej `vacation` i `other`, zgłoszenia pracownika o statusie `requested` innego rodzaju (ma liczyć się do grupy innych zgłoszeń, nie do wniosków) i usunięcia przez pracownika odrzuconego urlopu (`decidedLeaveBody` jest tylko `approved`).
- **Fix**: Dopisać te cztery kroki do bloku bazy (wiersze, których sesja nie może wstawić, wstawia klucz service-role) i po sobie je posprzątać.
  - Strength: Domyka dowód izolacji z Desired End State; koszt to kilkadziesiąt linii i jeden cykl bramek.
  - Tradeoff: Nowe wiersze zmieniają dokładne odczyty bloku, więc trzeba je usuwać w tym samym bloku.
  - Confidence: HIGH — ten sam wzorzec stosują istniejące kroki limitu.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix now). Korekta przy triage: krok z cudzym wnioskiem pokazuje, że pracownik niczego nie usuwa, ale nie wykryje samego wycięcia klauzuli własności z polityki usuwania, bo ten wiersz ukrywa też polityka odczytu. Pozostałe trzy kroki pilnują swoich reguł; kontrola uszkodzenia (limit liczący `requested` innego rodzaju) zaczerwieniła nowy krok.

### F2 — Teksty formularza zależne od rodzaju nie mają testu

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/absences/OwnAbsenceForm.tsx:42, src/components/hooks/useOwnAbsenceForm.ts:127
- **Detail**: Smoke czyta tylko HTML z serwera (zawsze teksty zgłoszenia), a plan wyklucza testy komponentów, więc regres pokazujący „Zgłoś nieobecność” albo komunikat limitu zgłoszeń przy urlopie nie wpadłby w żaden test. Punkt 2.5 sprawdził to ręcznie.
- **Fix**: Wyodrębnić czystą funkcję (teksty dla rodzaju i wybór komunikatu limitu) do `src/lib/services/own-absence.ts` i pokryć ją testem jednostkowym.
- **Decision**: SKIPPED

### F3 — Definicja wniosku w kilku miejscach, a alias typu zdjął zabezpieczenie

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/absences.ts:29-31, src/lib/services/absence.ts:111, src/types.ts:200
- **Detail**: `REQUEST_TYPE` i `REQUEST_STATUS` w module danych powtarzają wartości z `isPendingVacationRequest` (komentarz to przyznaje; w bazie są jeszcze trzy miejsca). `OwnAbsenceType = AbsenceType` nie pilnuje już w czasie kompilacji, że nowy rodzaj nieobecności nie trafi automatycznie do tego, co wpisuje pracownik; zostają lista `OWN_ABSENCE_TYPES` i baza.
- **Fix**: Wyeksportować jedną stałą z `services/absence.ts` i użyć jej w obu miejscach; alias zapisać jako `Extract<AbsenceType, "sick_leave" | "other" | "vacation">`.
- **Decision**: FIXED (Fix now: stała `PENDING_REQUEST` i alias `Extract`)

### F4 — Ten sam blok „catch → log → null” w dwóch stronach i podwójny log

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/planner/index.astro:14-18, src/pages/absences/index.astro:43-49
- **Detail**: Blok jest skopiowany do dwóch stron i zgodny z istniejącym blokiem kolizji, ale błąd bazy jest logowany dwa razy (raz w module danych, raz na stronie), a komentarz twierdzi, że strona loguje tylko brak licznika.
- **Fix**: Dodać w `src/lib/absences.ts` pomocnika zwracającego `number | null` z jednym logiem albo poprawić komentarz.
- **Decision**: FIXED (poprawione same komentarze; powielony blok i podwójny log zostają świadomie)

### F5 — Dwa założenia przestaną być prawdziwe od S-15

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261201120000_vacation_requests.sql:49-58, :76-86, src/pages/absences/[id].astro:44-45, scripts/smoke.mjs:9291
- **Detail**: (1) Odrzucone wnioski przestaną liczyć się do limitu, a pracownik nie może ich usunąć, więc wiersze mogą narastać ku limitowi 1000 odczytu reguł; limit niezakończonych wierszy na konto to teraz 20 (10 wniosków i 10 zgłoszeń). Każdy cykl wymaga decyzji planisty, więc ryzyko jest małe. (2) Zdanie „Akceptacji i odrzucenia jeszcze nie ma…” na stronie wniosku i jego kopia w smoke staną się nieprawdziwe. Licznik obejmuje wnioski z minionymi dniami, więc sam nie spadnie do zera przed S-15 (z wyboru autora).
- **Fix**: Dopisać oba punkty do niewiadomych S-15 w roadmapie.
- **Decision**: FIXED (Fix now)

### F6 — Dodatki poza planem (zgłoszone podczas implementacji)

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: src/pages/absences/[id].astro:95-100, src/lib/services/absence.ts:123, src/components/absences/DeleteAbsenceButton.tsx:10, src/components/absences/RemoveOwnAbsenceButton.tsx:10, src/components/hooks/useRemoveOwnAbsence.ts:17-21
- **Detail**: Link „Wróć do listy nieobecności” na stronie wniosku (za wiedzą autora), `formatPendingRequests` z testem, parametry `isRequest`, poprawiony komentarz i dwa kroki smoke dla `?requests=true` oraz `?requests=1&all=1`. Wszystko nieszkodliwe; plan o tych dodatkach nie mówi.
- **Fix**: Zapisać dodatki w `change.md`, żeby plan i kod się zgadzały przy archiwizacji.
- **Decision**: FIXED (Fix now)

## Po triage (2026-12-02)

`npm test` 2441/2441, `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke` 1484 kroki bez błędów.
