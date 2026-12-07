# Planner lists ui Implementation Plan

## Overview

Cztery listy planisty (`/employees`, `/shifts`, `/schedules`, `/absences`) przestają ucinać akcje, przechodzą na
tokeny i wspólne elementy z widocznym pierścieniem fokusu. Błąd odczytu dostaje polską stronę, a nagłówek stron pod
panelem linki między sekcjami.

Zarzuty z `research.md`: C1 → faza 2; C2 → faza 6; C3, C4, C5 → fazy 2–5.

## Current State Analysis

- Lista grafików ma osiem kolumn w kontenerze 896 px (`src/pages/schedules/index.astro:75-143`,
  `src/layouts/PlannerLayout.astro:17`); akcje są ucięte przy 768–1280 px na lokalnych danych.
- Odczyty rzucają wyjątek i nie ma `500.astro`: odpowiedź 500 jest pusta.
- Cztery listy to jeden wzorzec wpisany cztery razy, z literałami; ramki trzech tabel mają `overflow-hidden`.
- Linki i przyciski „Dodaj…” nie mają pierścienia fokusu; „Dodaj…” po najechaniu ma 4,12:1, podpowiedź
  `InviteButton` 4,03:1.
- Karta pracownika na telefonie pokazuje przycisk zaproszenia nad adresem e-mail.
- Między sekcjami chodzi się przez panel (`src/components/AppHeader.astro:18-21`).

## Desired End State

- Na każdej liście przy 390, 768, 1024 i 1280 px akcje są widoczne albo osiągalne przewinięciem ramki; na liście
  grafików żaden link akcji nie leży poza ramką, także przy najdłuższych dozwolonych nazwach.
- Listy, `InviteButton` i `ScheduleNotice` nie mają literałów i korzystają ze wspólnych elementów; strażnik ich
  pilnuje.
- Fokus linków i przycisków to pierścień z `--ring`, w `forced-colors` obrys.
- Wymuszony błąd odczytu pokazuje polską stronę z „Spróbuj ponownie” i „← Strona główna”, status 500.
- Strony pod panelem mają linki Pracownicy, Zmiany, Grafiki, Nieobecności z zaznaczoną sekcją.
- Zrzuty przed i po, bez prawdziwych nazwisk, e-maili, nazw zmian i etykiet, są w folderze zmiany.

### Key Discoveries:

- Smoke test wymaga w wierszu grafiku dokładnie ośmiu komórek w obecnej kolejności
  (`scripts/smoke.mjs:1859-1882,5947-5958`), dwóch wpisów na pracownika i nieobecność z `data-*`
  (`:2277-2289`, `:3674-3675`), przycisku zaproszenia z samym tekstem (`:2250-2253`).
- Lista nieobecności: jeden `h1` „Nieobecności (n)”, tytuł, link „Dodaj nieobecność”, noty na `<p>`, `<a>` i `<span>`
  z atrybutami `data-absence-*` (`:3752-3785`, `:9664-9667`).
- `/my-schedule` i `/my-absences` mają w smoke teście dokładną listę linków (`:7010-7013`, `:11282-11285`,
  `:11388-11391`), a karta panelu liczy linki do `/absences` (`:3974-3981`). Wszystkie te strony mają
  `showBackLink={false}`, więc nawigacja pokazywana razem z linkiem powrotu ich nie dotyka.
- Astro renderuje `500.astro` przez middleware dla pierwotnego żądania; gdy middleware rzuci, ponawia bez niego, a gdy
  strona błędu sama zawiedzie, zwraca pustą odpowiedź (`node_modules/astro/dist/core/errors/default-handler.js`).
- `PlannerLayout` ma wariant `wide`; Tailwind 4.3.3 ma `wrap-anywhere`; `buttonVariants` ma już pierścień i
  `focus-visible:outline-hidden` (`src/components/ui/button.tsx:8`).
- Zaproszenie nie pyta o potwierdzenie (`src/components/hooks/useInviteEmployee.ts:69-93`), więc stany przycisku da
  się wymusić podstawionym `fetch`. Komunikat sukcesu zawiera adres pracownika (`:27-36`), więc nie trafia na zrzuty.

## What We're NOT Doing

- Rozbieżności „Bez konta” / „Wyślij ponownie” (osobne zadanie; dotyczy logiki, nie wyglądu).
- Panelu `/planner`, podstron i formularzy sekcji, siatek grafiku, `/my-schedule`, `/my-absences`, `/dashboard`,
  `/access-denied` (poza tym, co zmienia im `ScheduleNotice`, `InviteButton` i nagłówek).
- Usuwania ani łączenia kolumn, sortowania, filtrowania, stronicowania.
- Skracania kart grafików na telefonie.
- Komunikatu błędu osobnego dla każdej listy i zmian w logowaniu błędów.
- Zmiany nazw `scripts/start-page-shots.mjs` i `AuthCard.astro`, testów w Firefoksie.

## Implementation Approach

Najpierw bramka i punkt odniesienia, potem jeden widok na fazę. Wspólne elementy powstają w fazie 2 razem z listą,
która ma najpoważniejszy problem, a fazy 3–5 je przyjmują. Elementy, na których smoke test szuka atrybutów, zostają w
stronach; do wspólnych plików trafiają nagłówek, ramki i klasy. Błąd i nawigacja są osobną fazą, bo wychodzą poza
listy.

## Critical Implementation Details

- **Kolejność:** zrzuty „przed” powstają, zanim zmieni się którakolwiek lista.
- **Dane osobowe:** lokalna baza może mieć dane autora. Zrzut wolno zapisać tylko po podmianie i udanej kontroli;
  po każdym kliknięciu na stronie kontrolę trzeba powtórzyć. Nie wypisuj treści wierszy na konsolę.
- **Środowisko:** `.dev.vars` w worktree ma wyłącznie wartości lokalnego stacku; nie kopiuj plików z głównego
  checkoutu, nie uruchamiaj `supabase db reset` ani `supabase stop`. Po teście z pośrednikiem przywróć
  `dist/server/.dev.vars`. Serwer podglądu zatrzymuj po właścicielu portu 4321, po sprawdzeniu, że to własny proces.
- **Łamanie tekstu:** `wrap-anywhere` w komórce pozwala kolumnie zwęzić się do jednego znaku, więc tekst w takiej
  komórce potrzebuje szerokości minimalnej, żeby zwykłe wyrazy nie pękały.

## Phase 1: Bramka i zrzuty „przed”

### Overview

Skrypt zrzutów umie fotografować listy bez danych osobowych i mierzy, czy akcje mieszczą się w ramce.

### Changes Required:

#### 1. Skrypt zrzutów

**File**: `scripts/start-page-shots.mjs`

**Intent**: Ta sama bramka obejmuje listy planisty.

**Contract**: Nowy zestaw `lists` (`--only lists`; bez `--only` także on), tylko z kontem planisty. Dane podmienia w
DOM: nazwiska i imiona, e-maile, nazwy zmian, etykiety grafików; daty, liczby i statusy zostają. Przed każdym
zapisem kontrola: każde pole z danymi ma wartość zmyśloną, a każdy adres na stronie kończy się na `@example.com`;
inaczej skrypt kończy się błędem i nie zapisuje pliku. Zrzuty:

| Nazwa                                      | Strona i stan                                            | Szerokość      |
| ------------------------------------------ | -------------------------------------------------------- | -------------- |
| `list-<sekcja>`                            | każda z czterech list                                    | 1280, 768, 390 |
| `list-absences-requests`                   | `/absences?requests=1`                                   | 1280           |
| `list-<sekcja>-focus-N`, `-forced-focus-N` | pierwsze przystanki Tab, bez i z `forced-colors`         | 1280           |
| `list-<sekcja>-hover-add`, `-hover-row`    | „Dodaj…” i pierwszy link wiersza                         | 1280           |
| `list-employees-invite-pending`, `-error`  | kliknięty pierwszy aktywny przycisk, `fetch` podstawiony | 1280           |

Dla każdej listy i szerokości 768, 1024, 1280 skrypt wypisuje szerokość ramki i tabeli oraz liczbę linków akcji poza
ramką, dla wartości zwykłych i najdłuższych dozwolonych (bez spacji). Nie wysyła zaproszeń.

#### 2. Zrzuty „przed”

**File**: `context/changes/planner-lists-ui/screenshots/before/`

**Intent**: Punkt odniesienia na niezmienionym kodzie.

**Contract**: Wszystkie pozycje zestawu `lists`.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/before/` są zrzuty wszystkich pozycji zestawu `lists`
- Po próbnym pominięciu jednej podmiany skrypt kończy się błędem i nie zapisuje zrzutu (próba cofnięta)

#### Manual Verification:

- Na zrzutach „przed” nie ma prawdziwych nazwisk, e-maili, nazw zmian ani etykiet

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie przed commitem zrzutów.

---

## Phase 2: Wspólne elementy i grafiki

### Overview

Powstają wspólne elementy list, a `/schedules` przechodzi na nie i przestaje ucinać akcje (C1, C3–C5).

### Changes Required:

#### 1. Wspólne elementy list

**File**: `src/components/lists/ListHeader.astro`, `EmptyState.astro`, `TableFrame.astro`, `classes.ts` (nowe)

**Intent**: Jeden nagłówek, stan pusty, ramka tabeli i zestaw klas zamiast czterech kopii.

**Contract**:

- `ListHeader`: `title`, `count`, `actionHref`, `actionLabel`; jeden `h1` o tekście „title (count)” z gradientem
  `title-from`/`title-to`; akcja to `<a>` z `buttonVariants()`.
- `EmptyState`: ramka z treścią ze slotu (`border-border bg-secondary text-muted-foreground`).
- `TableFrame`: `from: "md" | "lg"` (od tej szerokości widać tabelę); ramka z `overflow-x-auto`.
- `classes.ts`: link wiersza (jak linki `AppHeader`: `text-link`, pierścień, `focus-visible:outline-hidden`), karta,
  nagłówek i komórka tabeli, `tbody` z `divide-border`. Wiersze i karty z `data-*` zostają w stronach.

#### 2. Lista grafików

**File**: `src/pages/schedules/index.astro`

**Intent**: Akcje widoczne przy każdej szerokości, wygląd z tokenów.

**Contract**: `PlannerLayout wide`; tabela od `lg` (1024 px), karty poniżej; osiem komórek w obecnej kolejności;
teksty i `aria-label` linków bez zmian; etykieta łamie się także bez spacji, w tabeli i w karcie.

#### 3. Nota o grafiku

**File**: `src/components/schedules/ScheduleNotice.astro`

**Intent**: Nota na tokenach ostrzeżenia.

**Contract**: `border-warning/20 bg-warning/10 text-warning-foreground`; treść i `role="note"` bez zmian. Widoczna
też na `/my-schedule` i trzech stronach grafiku.

#### 4. Strażnik

**File**: `src/lib/ui-guard.test.ts`

**Intent**: Pilnować nowych i przepisanych plików.

**Contract**: Dochodzą cztery pliki z `components/lists/`, `pages/schedules/index.astro` i `ScheduleNotice.astro`.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- Strażnik z nowymi plikami przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta)
- `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview`
- Pomiar `/schedules` przy 768, 1024 i 1280 px: 0 linków akcji poza ramką, także z najdłuższymi nazwami

#### Manual Verification:

- Lista grafików na desktopie, przy 768 px i na telefonie jest czytelna, a zwykłe wyrazy nie pękają w środku
- Fokus klawiatury na „Nowy grafik” i linkach wierszy to widoczny pierścień

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Zmiany

### Overview

`/shifts` przechodzi na wspólne elementy.

### Changes Required:

#### 1. Lista zmian

**File**: `src/pages/shifts/index.astro`, `src/lib/ui-guard.test.ts`

**Intent**: Ta sama budowa i zachowanie co lista grafików.

**Contract**: `ListHeader`, `EmptyState`, `TableFrame from="md"`, klasy wspólne; nazwa łamie się także bez spacji;
„następnego dnia” w `text-muted-foreground`; teksty i `aria-label` bez zmian. Strona dochodzi do strażnika.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- `npm run smoke` przechodzi na lokalnym stacku
- Pomiar `/shifts` przy 768, 1024 i 1280 px: 0 linków akcji poza ramką, także z najdłuższymi nazwami

#### Manual Verification:

- Lista zmian na desktopie i telefonie wygląda poprawnie, z czytelnym „następnego dnia”

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 4: Pracownicy

### Overview

`/employees` i przycisk zaproszenia przechodzą na wspólne elementy i tokeny; karta na telefonie dostaje nową
kolejność.

### Changes Required:

#### 1. Lista pracowników

**File**: `src/pages/employees/index.astro`

**Intent**: Wspólne elementy i adres nad przyciskiem, który na niego wysyła.

**Contract**: Jak w fazie 3; nazwisko i e-mail łamią się także bez spacji. Karta: nazwisko i imię, e-mail, etat,
stan konta z przyciskiem, „Edytuj”. Tabela bez zmiany kolumn; `data-employee-id` na `<tr>` i `<li>`.

#### 2. Przycisk zaproszenia

**File**: `src/components/employees/InviteButton.tsx`, `src/lib/ui-guard.test.ts`

**Intent**: Kolory z wariantów `Button` i tokenów, czytelna podpowiedź.

**Contract**: „Zaproś” w wariancie domyślnym, pozostałe w `outline` lub `secondary`, bez nadpisanych kolorów;
podpowiedź `text-muted-foreground`, sukces `text-success`, błąd `text-destructive`; w przycisku sam tekst;
zachowanie bez zmian. Widoczny też na `/employees/[id]`. Oba pliki dochodzą do strażnika.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- `npm run smoke` przechodzi na lokalnym stacku
- Pomiar `/employees`: 0 linków akcji poza ramką przy 768, 1024 i 1280 px i brak przewijania strony w bok przy 390 px, także z najdłuższymi nazwami

#### Manual Verification:

- Lista i karty pracowników oraz przycisk na stronie edycji pracownika wyglądają poprawnie
- Przycisk bez e-maila jest wyraźnie wyłączony, a podpowiedź czytelna

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 5: Nieobecności

### Overview

`/absences` z notami przechodzi na wspólne elementy i tokeny.

### Changes Required:

#### 1. Lista nieobecności

**File**: `src/pages/absences/index.astro`, `src/lib/ui-guard.test.ts`

**Intent**: Ta sama budowa co pozostałe listy, noty na tokenach.

**Contract**: Wspólne elementy; nazwisko łamie się także bez spacji; nota o wnioskach i o kolizjach
`text-warning-foreground`, link kolizji `text-warning` z podkreśleniem i pierścieniem fokusu; nota widoku i dopisek o
źródle `text-muted-foreground`; „Pokaż wnioski” i link widoku z klasą linku wiersza, o wysokości co najmniej 24 px;
elementy not, atrybuty `data-absence-*`, teksty i trzy stany puste bez zmian. Strona dochodzi do strażnika.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- `npm run smoke` przechodzi na lokalnym stacku
- Pomiar `/absences`: 0 linków akcji poza ramką przy 768, 1024 i 1280 px i brak przewijania strony w bok przy 390 px, także z najdłuższymi nazwami

#### Manual Verification:

- Noty, kolizje i widok wniosków są czytelne na desktopie i telefonie

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 6: Błąd odczytu i nawigacja

### Overview

Polska strona błędu dla całej aplikacji (C2) i linki sekcji na stronach pod panelem.

### Changes Required:

#### 1. Strona błędu

**File**: `src/pages/500.astro` (nowy), `src/lib/ui-guard.test.ts`

**Intent**: Błąd serwera ma komunikat i drogę powrotu zamiast pustej odpowiedzi.

**Contract**: `Layout` i `AuthCard` z tytułem „Nie udało się wczytać strony”; zdanie „Coś poszło nie tak po stronie
serwera. Spróbuj ponownie za chwilę.”; link „Spróbuj ponownie” na adres żądania (ścieżka i parametry); „← Strona
główna” z `AuthCard`. Nie czyta `Astro.locals`, nie pokazuje treści błędu, `Cache-Control: no-store`. Plik dochodzi
do strażnika.

#### 2. Pośrednik do sprawdzania błędu

**File**: `scripts/failing-supabase-proxy.mjs` (nowy)

**Intent**: Powtarzalny sposób wymuszenia błędu odczytu bez ruszania bazy.

**Contract**: Nasłuchuje tylko na `127.0.0.1`, odmawia, gdy cel nie jest lokalny; przepuszcza `/auth/v1/*`, na
`/rest/v1/*` odpowiada 500; nie wypisuje nagłówków ani treści. Nagłówek pliku opisuje procedurę: wskazać go w
`dist/server/.dev.vars`, uruchomić `preview`, potem przywrócić plik.

#### 3. Nawigacja sekcji

**File**: `src/lib/services/planner-sections.ts` i `.test.ts` (nowe), `src/components/AppHeader.astro`

**Intent**: Jedno kliknięcie między sekcjami.

**Contract**: Moduł podaje cztery sekcje (adres, nazwa: Pracownicy, Zmiany, Grafiki, Nieobecności) i sekcję dla
ścieżki (lista i jej podstrony; inne ścieżki, w tym `/my-absences`, bez sekcji). `AppHeader` pokazuje
`<nav aria-label="Sekcje planisty">`, gdy ma link powrotu i rola to planista; bieżąca sekcja ma `aria-current="page"`
na liście, `"true"` na podstronie, i różni się nie tylko kolorem. Panel, strona główna i strony pracownika bez zmian.

#### 4. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Zablokować w CI nawigację.

**Contract**: Planista na liście: cztery linki w `nav`, `aria-current="page"` na swojej sekcji; na podstronie
`"true"`; `/planner` bez `nav`. Istniejące dokładne listy linków stron pracownika bez zmian.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z testami modułu sekcji
- `npm run lint`, `npx astro check` i `npm run build` przechodzą
- `npm run smoke` przechodzi z nowymi krokami na lokalnym stacku
- Przez pośrednik każda z czterech list i jedna podstrona odpowiadają 500 z polską stroną błędu

#### Manual Verification:

- Strona błędu jest czytelna na desktopie i telefonie, a „Spróbuj ponownie” wraca na ten sam adres
- Nawigacja mieści się w nagłówku na desktopie i telefonie i pokazuje bieżącą sekcję

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 7: Stany, bramka i zabezpieczenie

### Overview

Dowód dla siedmiu stanów i reguła obejmująca nowe elementy.

### Changes Required:

#### 1. Zrzuty „po” i macierz stanów

**File**: `scripts/start-page-shots.mjs`, `context/changes/planner-lists-ui/screenshots/after/`,
`context/changes/planner-lists-ui/visual-gate.md`

**Intent**: Pokazać końcowy wygląd i każdy stan.

**Contract**: Zestaw `lists` w `after/`, uzupełniony o nawigację przy 390 px i stronę błędu przy 1280 i 390 (robioną
osobnym przebiegiem przez pośrednik). Tabela stanów: `default`, `hover`, `focus-visible` (także `forced-colors`),
`disabled` (zaproszenie bez e-maila i w trakcie), `error` (strona błędu, błąd zaproszenia), `loading`
(„Wysyłanie...”; strony renderowane na serwerze N/A), `empty` (widok wniosków, gdy jest pusty; inne N/A z powodem:
jeden komponent, a lokalnych danych nie wolno usuwać). Sekcja „Czego bramka nie obejmuje”.

#### 2. Reguła dla agenta

**File**: `CLAUDE.md`

**Intent**: Kolejny agent buduje listy ze wspólnych elementów.

**Contract**: Punkt „Design tokens (UI)”: `components/lists/`, listy i `500.astro` pod strażnikiem, zestawy bramki
`start`, `auth`, `lists`; nowa lista używa `ListHeader`, `EmptyState`, `TableFrame` i klas z `classes.ts`, długi
tekst ma `wrap-anywhere` z szerokością minimalną. „Commands” i opis smoke testu wymieniają pośrednik i nawigację.

### Success Criteria:

#### Automated Verification:

- Strażnik oblewa po próbnym dopisaniu literału do listy (próba cofnięta)
- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A, i przeszła kontrola podmiany

#### Manual Verification:

- Na zrzutach „po” nie ma prawdziwych danych, a w `visual-gate.md` każdy stan jest pokazany albo oznaczony N/A z powodem
- Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i zgadza się z tym, czego pilnuje strażnik

**Implementation Note**: Po tej fazie zmiana idzie do `/10x-impl-review`.

---

## Testing Strategy

### Unit Tests:

- `planner-sections`: sekcja dla list, podstron, adresu z ukośnikiem, ścieżek spoza sekcji i podobnych nazw
  (`/my-absences`, `/employees-x`).
- Strażnik literałów na wszystkich nowych i przepisanych plikach.

### Integration Tests:

- `npm run smoke`: istniejące kroki list i not, nowe kroki nawigacji.
- Przebieg z pośrednikiem: strona błędu na listach i podstronie.

### Manual Testing Steps:

1. Każda lista przy 1280, 768 i 390 px; Tab przez linki i „Dodaj…”, także w wysokim kontraście.
2. Lista grafików: otwarcie „Obsadź” i „Podgląd” bez przewijania w bok.
3. Przycisk zaproszenia bez e-maila i na stronie edycji pracownika.
4. Nieobecności: „Pokaż starsze”, „Pokaż wnioski”, link kolizji.
5. Przejścia nawigacją między sekcjami i z podstrony.

## Performance Considerations

Bez nowych zależności i bez nowego kodu po stronie klienta. Lista grafików renderuje te same dwa warianty co dotąd.

## Migration Notes

Bez migracji bazy i nowych zmiennych środowiskowych. Wdrożenie jak zwykle (`npx wrangler deploy`).

## References

- Badanie i zarzuty: `context/changes/planner-lists-ui/research.md`
- Decyzje i kontekst: `context/changes/planner-lists-ui/change.md`
- Wzorzec fokusu linków: `src/components/AppHeader.astro:13-14`
- Wspólna karta: `src/components/auth/AuthCard.astro`
- Poprzednie zmiany UI: `context/archive/2026-12-03-start-page-ui/`, `context/archive/2026-12-03-signin-page-ui/`
- Reguła o `forced-colors`: `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Bramka i zrzuty „przed”

#### Automated

- [x] 1.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 28454f5
- [x] 1.2 W `screenshots/before/` są zrzuty wszystkich pozycji zestawu `lists` — 28454f5
- [x] 1.3 Po próbnym pominięciu jednej podmiany skrypt kończy się błędem i nie zapisuje zrzutu (próba cofnięta) — 28454f5

#### Manual

- [x] 1.4 Na zrzutach „przed” nie ma prawdziwych nazwisk, e-maili, nazw zmian ani etykiet — 28454f5

### Phase 2: Wspólne elementy i grafiki

#### Automated

- [x] 2.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — bf54c02
- [x] 2.2 Strażnik z nowymi plikami przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta) — bf54c02
- [x] 2.3 `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview` — bf54c02
- [x] 2.4 Pomiar `/schedules` przy 768, 1024 i 1280 px: 0 linków akcji poza ramką, także z najdłuższymi nazwami — bf54c02

#### Manual

- [x] 2.5 Lista grafików na desktopie, przy 768 px i na telefonie jest czytelna, a zwykłe wyrazy nie pękają w środku — bf54c02
- [x] 2.6 Fokus klawiatury na „Nowy grafik” i linkach wierszy to widoczny pierścień — bf54c02

### Phase 3: Zmiany

#### Automated

- [x] 3.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — c8e48e8
- [x] 3.2 `npm run smoke` przechodzi na lokalnym stacku — c8e48e8
- [x] 3.3 Pomiar `/shifts` przy 768, 1024 i 1280 px: 0 linków akcji poza ramką, także z najdłuższymi nazwami — c8e48e8

#### Manual

- [x] 3.4 Lista zmian na desktopie i telefonie wygląda poprawnie, z czytelnym „następnego dnia” — c8e48e8

### Phase 4: Pracownicy

#### Automated

- [x] 4.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 900c715
- [x] 4.2 `npm run smoke` przechodzi na lokalnym stacku — 900c715
- [x] 4.3 Pomiar `/employees`: 0 linków akcji poza ramką przy 768, 1024 i 1280 px i brak przewijania strony w bok przy 390 px, także z najdłuższymi nazwami — 900c715

#### Manual

- [x] 4.4 Lista i karty pracowników oraz przycisk na stronie edycji pracownika wyglądają poprawnie — 900c715
- [x] 4.5 Przycisk bez e-maila jest wyraźnie wyłączony, a podpowiedź czytelna — 900c715

### Phase 5: Nieobecności

#### Automated

- [x] 5.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 20b4596
- [x] 5.2 `npm run smoke` przechodzi na lokalnym stacku — 20b4596
- [x] 5.3 Pomiar `/absences`: 0 linków akcji poza ramką przy 768, 1024 i 1280 px i brak przewijania strony w bok przy 390 px, także z najdłuższymi nazwami — 20b4596

#### Manual

- [x] 5.4 Noty, kolizje i widok wniosków są czytelne na desktopie i telefonie — 20b4596

### Phase 6: Błąd odczytu i nawigacja

#### Automated

- [x] 6.1 `npm test` przechodzi z testami modułu sekcji — 2064995
- [x] 6.2 `npm run lint`, `npx astro check` i `npm run build` przechodzą — 2064995
- [x] 6.3 `npm run smoke` przechodzi z nowymi krokami na lokalnym stacku — 2064995
- [x] 6.4 Przez pośrednik każda z czterech list i jedna podstrona odpowiadają 500 z polską stroną błędu — 2064995

#### Manual

- [x] 6.5 Strona błędu jest czytelna na desktopie i telefonie, a „Spróbuj ponownie” wraca na ten sam adres — 2064995
- [x] 6.6 Nawigacja mieści się w nagłówku na desktopie i telefonie i pokazuje bieżącą sekcję — 2064995

### Phase 7: Stany, bramka i zabezpieczenie

#### Automated

- [x] 7.1 Strażnik oblewa po próbnym dopisaniu literału do listy (próba cofnięta) — b0a4613
- [x] 7.2 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — b0a4613
- [x] 7.3 W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A, i przeszła kontrola podmiany — b0a4613

#### Manual

- [x] 7.4 Na zrzutach „po” nie ma prawdziwych danych, a w `visual-gate.md` każdy stan jest pokazany albo oznaczony N/A z powodem — b0a4613
- [x] 7.5 Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i zgadza się z tym, czego pilnuje strażnik — b0a4613
