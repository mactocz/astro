<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Signin page ui Implementation Plan

- **Plan**: context/changes/signin-page-ui/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-03
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 6 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Weryfikacja

Przejrzano commity `878ff6d..88dcc16` względem `c45a9c0`. Braków w kodzie względem planu nie ma, a lista „What We're
NOT Doing” nie jest naruszona.

- `npm run lint` czysty, `npx astro check` 0 błędów i 0 ostrzeżeń, `npm test` 2654/2654 w 31 plikach, `npm run build`
  przechodzi. Użyty Node 24.20.0 (`.nvmrc`: 22.14.0).
- `npm run smoke` na lokalnym stacku przeciw `npm run preview`: 1645 PASS, 0 FAIL.
- `scripts/start-page-shots.mjs --only auth` (do katalogu poza repozytorium): te same 40 nazw co w `screenshots/after/`,
  36 plików bajtowo identycznych; różnią się trzy zrzuty formularza zmiany (losowy e-mail planisty) i
  `signin-loading` (spinner). W `forced-colors` obrys 2 px na każdym przystanku obu stron.
- Strażnik oblewa po tymczasowym literale w `signin.astro` i w `FormField.tsx`; po przywróceniu 45/45.
- `POST /api/auth/signin` z JSON, bez pól, z plikiem i z zepsutym `multipart`: 302 `?error=failed`, bez 500; obcy
  `Origin`: 403.
- Prettier na zmienionych plikach: jedyne ostrzeżenie dotyczy tabeli w bloku 10x-cli w `CLAUDE.md` i jest już na bazie.
- Punkty ręczne: obejrzane cztery zrzuty zgadzają się z odhaczeniami. Prawdziwe „Wstecz” z 4.5 było sprawdzone tylko
  symulacją `pageshow`, co `visual-gate.md` mówi wprost.
- Nie powtórzono: porównania piksel w piksel po zmianie tokenów (1.3).

Dodatki spoza planu, bez ustalenia: stała `SIGN_IN_PATH`, blokada drugiego wysłania w `useSignInForm`, dodatkowe
asercje smoke testu i zrzuty `setpassword-hover/validation/error/loading` (bez odpowiedników w `before/`).

Po triage (2026-12-04; werdykty i liczby ustaleń wyżej opisują stan sprzed poprawek): `npm run lint` i
`npx astro check` czyste, `npm test` 2657/2657, `npm run build` przechodzi, `npm run smoke` 1646 PASS, 0 FAIL.
Zrzuty zestawu `auth` różnią się od zapisanych tylko e-mailem planisty i spinnerem. Odstępstwa od planu przyjęte w
triage: odblokowanie przycisku po 15 s (F4) i przeniesienie na tokeny formularzy spoza tych dwóch widoków (F6).

## Findings

### F1 — Wpis sprzed hydratacji ginie, a poprawiony e-mail wraca do starego

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useSignInForm.ts:10-11
- **Detail**: Pola są kontrolowane, a stan startuje od `initialEmail` i `""`, nie od tego, co jest już w DOM.
  Odtworzone w Edge z wstrzymanymi skryptami `/_astro/*.js`: (1) oba pola wypełnione przed hydratacją, po kliknięciu
  „Podaj adres e-mail.” i „Podaj hasło.”, a pola są wyczyszczone; (2) przywrócony `stary@…` poprawiony przed
  hydratacją na `poprawiony@…` wraca do `stary@…` w chwili wpisywania hasła i taki zostałby wysłany. Przypadek 1
  istniał przed zmianą (ten sam `useState("")`), przypadek 2 wprowadza zapamiętany e-mail. Menedżerów haseł nie
  sprawdzano.
- **Fix**: Po zamontowaniu przepisać w `useSignInForm` wartości `#email` i `#password` z DOM do stanu.
  - Strength: Zmiana w jednym hooku; kontrakt wspólnego `FormField` i działanie bez JavaScriptu zostają.
  - Tradeoff: Testy w workerd nie mają DOM, więc zabezpieczenie sprawdza się tylko w przeglądarce.
  - Confidence: MED — po hydratacji DOM nadal ma wpisane wartości, ale samej poprawki nie wypróbowano.
  - Blind spot: Czy reguły lint dla hooków przyjmą `setState` w efekcie.
- **Decision**: FIXED — `setState` w efekcie odrzuciła reguła `react-hooks/set-state-in-effect`, więc wartości
  przejmuje callback ref formularza (`formRef` w `useSignInForm`, `ref` w `SignInForm`). Oba przypadki sprawdzone w
  Edge; lint, `astro check`, testy i build przechodzą.

### F2 — Przyczyna nieudanego logowania nie trafia nigdzie

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signin.ts:44-48
- **Detail**: Zły klucz, niedostępny Auth, `user_banned` czy `email_not_confirmed` dają `?error=failed` i nic w logu.
  Przed zmianą `error.message` było w adresie i na stronie. `observability` w `wrangler.jsonc` jest włączone, a sąsiednia
  trasa `set-password` loguje status i kod (`set-password.ts:88-90`).
- **Fix**: Dla błędów innych niż `invalid_credentials` zapisać `console.error` ze statusem i kodem, bez e-maila i
  `message`, jak `logAuthFailure`.
- **Decision**: FIXED — `signin.ts` zapisuje `signin failed: <status> <code>` dla błędów innych niż
  `invalid_credentials`; lint i `astro check` przechodzą.

### F3 — README nadal mówi o `lang="en"` na stronie logowania

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: README.md:265
- **Detail**: Opis smoke testu ma „(and `lang="en"` on the sign-in page)”. Strona jest po polsku, a smoke test wymaga
  braku `lang="en"` (`smoke.mjs:11108`). Opis nie wymienia też nowych kroków logowania. Plan: „Opis zgadza się z
  zachowaniem”; w `CLAUDE.md` to zdanie poprawiono.
- **Fix**: Zastąpić nawias opisem kroków strony logowania (polska treść, kod błędu, jednorazowy e-mail,
  przekierowanie zalogowanych).
- **Decision**: FIXED — nawias usunięty z `README.md`, dopisane zdanie o krokach strony logowania.

### F4 — Po zatrzymaniu wysyłania przycisk zostaje zablokowany

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/hooks/useSignInForm.ts:15-31
- **Detail**: Odtworzone: Esc/Stop, gdy serwer jeszcze nie odpowiedział, zostawia wyłączony „Logowanie...”. Poprawienie
  hasła go nie odblokowuje, pomaga tylko przeładowanie. Implementacja jest zgodna z planem, który przewidział tylko
  `pageshow` z `persisted`; luka jest w planie.
- **Fix A ⭐ Recommended**: Zerować `pending` także po limicie czasu (np. 15 s).
  - Strength: Obejmuje każde przerwane wysłanie, bez zmiany zwykłego przebiegu.
  - Tradeoff: Próg jest umowny; przy bardzo wolnym serwerze można wysłać drugi raz.
  - Confidence: MED — kilka linii w jednym hooku, nie wypróbowano.
  - Blind spot: Czas odpowiedzi Auth w produkcji nie był mierzony.
- **Fix B**: Zaakceptować i dopisać w `visual-gate.md` do „Czego bramka nie obejmuje”.
  - Strength: Bez kodu i bez progu czasowego.
  - Tradeoff: Użytkownik po Esc musi sam odświeżyć stronę.
  - Confidence: HIGH — zachowanie jest odtworzone i opisane.
  - Blind spot: Nie wiadomo, jak często ktoś przerywa logowanie.
- **Decision**: FIXED — Fix A: `pending` zeruje się po 15 s (`SENDING_TIMEOUT_MS` w `useSignInForm`). W Edge po
  zatrzymaniu wysyłania przycisk wraca po 15 s; lint, `astro check`, testy i build przechodzą.

### F5 — Przy otwartej sesji błąd logowania znika bez śladu

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/middleware.ts:34-35
- **Detail**: Stara karta z formularzem, w drugiej ktoś się zalogował: błędne hasło w starej karcie daje 302 na
  `?error=…`, a middleware przekierowuje na stronę zalogowanego. Wygląda to na udane logowanie, choć sesja może należeć
  do kogoś innego. Dostępu to nie poszerza. Wynika z kodu, nie odtworzono w przeglądarce. Zgodne z kontraktem planu i
  decyzją „zalogowany nie widzi formularza”.
- **Fix A ⭐ Recommended**: Zaakceptować i zapisać jako znane ograniczenie.
  - Strength: Zostaje prosta reguła i decyzja autora z badania.
  - Tradeoff: Na współdzielonym komputerze efekt może zmylić.
  - Confidence: HIGH — wymaga dwóch kart i dwóch osób.
  - Blind spot: Nie wiadomo, czy komputery planisty i pracowników są współdzielone.
- **Fix B**: Nie przekierowywać, gdy `error` to znany kod.
  - Strength: Komunikat o nieudanej próbie jest widoczny.
  - Tradeoff: Zalogowany zobaczy formularz po wejściu z linku z kodem; potrzebne testy i krok smoke.
  - Confidence: MED — reguła musiałaby poznać parametr adresu.
  - Blind spot: Nie sprawdzono, co robi ponowne logowanie przy otwartej sesji innego konta.
- **Decision**: ACCEPTED — Fix A: kod bez zmian, ograniczenie opisane w punkcie „Sign-in” w `CLAUDE.md`.

### F6 — Kopie dawnych klas `FormField` rozjechały się z nim

- **Severity**: 👁 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Pattern Consistency
- **Location**: src/components/absences/AbsenceForm.tsx:51-76
- **Detail**: `AbsenceForm`, `OwnAbsenceForm` i `EmployeeForm` mają własne kontrolki obok `FormField`. Po zmianie w
  jednym formularzu są dwa odcienie błędu (`red-300` i token `red-400`) i różne etykiety. Te kontrolki mają nadal
  `focus:outline-none` z pierścieniem, wbrew regule z `lessons.md` (naruszenie sprzed zmiany; podobnie w
  `StaffingGrid`, `EmployeePicker`, `AssignmentGrid`). Plan wyłączył literały w innych widokach.
- **Fix**: Osobna zmiana: te kontrolki na tokeny i `focus-visible:outline-hidden`, pliki dopisane do strażnika.
  - Strength: Zakres tej zmiany zostaje, a naruszenie reguły dostaje własne zadanie.
  - Tradeoff: Do tego czasu formularze nieobecności i pracownika są niespójne.
  - Confidence: HIGH — wystąpienia potwierdzone wyszukiwaniem.
  - Blind spot: Tych formularzy nie obejrzano w `forced-colors`.
- **Decision**: FIXED — inaczej niż w propozycji, w tej zmianie (decyzja autora, wbrew „What We're NOT Doing”):
  `AbsenceForm`, `OwnAbsenceForm` i `EmployeeForm` na tokenach i pod strażnikiem, reguła w `CLAUDE.md` uzupełniona. W
  `StaffingGrid`, `EmployeePicker` i `AssignmentGrid` tylko `outline-none` → `outline-hidden`, kolory bez zmian. Zrzuty
  przed i po (poza repozytorium): trzy kontrolki, które w `forced-colors` nie miały fokusu, mają obrys 2 px. Siatek
  nie obejrzano w przeglądarce. Lint, `astro check`, testy 2657/2657 i build przechodzą.

### F7 — `visual-gate.md` ma nieścisłości

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/signin-page-ui/visual-gate.md:35-36
- **Detail**: „Z sześciu pozostałych formularzy … na zrzutach jest tylko dodawanie zmiany”: jednym z tych sześciu jest
  `set-password`, który ma zrzuty. Wśród komunikatów bez zrzutu brakuje `failed`. Tabela nie ma obiecanej w planie
  kolumny „wynik”, więc `default` i `error` nie mają zapisanego wyniku.
- **Fix**: Poprawić na „pięciu (poza logowaniem i `set-password`)”, dopisać `failed` i wynik dla `default` i `error`.
- **Decision**: FIXED — `visual-gate.md` poprawiony; dopisane też, że formularzy z F6 nie ma na zrzutach w
  repozytorium.

### F8 — Komentarz o pustych polach jest nieprawdziwy, a kontrakt bez testu

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/signin.ts:12
- **Detail**: Komentarz mówi, że brakujące pole Auth odrzuca „like any wrong credentials”. Przy pustym e-mailu lokalny
  Auth odpowiada `validation_failed`, więc strona pokazuje `failed`, nie `invalid_credentials`. Kontraktu „brak pól
  lub inny typ nie powoduje błędu serwera” nie pilnuje żaden test ani krok smoke (ręcznie: działa).
- **Fix**: Poprawić komentarz i dodać krok smoke: `POST` z ciałem JSON daje 302 `?error=failed`.
- **Decision**: FIXED — komentarz w `signin.ts` poprawiony, krok dodany w `scripts/smoke.mjs`; `npm run smoke`
  1646 PASS, 0 FAIL.

### F9 — Walidacja logowania nie przenosi fokusu na błędne pole

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/components/hooks/useSignInForm.ts:33-39
- **Detail**: Pięć innych hooków formularzy ma `focusFirstInvalid` (np. `useSetPasswordForm.ts:20-25`), nowy hook nie.
  Po wysłaniu pustego formularza fokus zostaje na przycisku. Dawny formularz też tego nie robił.
- **Fix**: Dodać ten sam helper z kolejnością `email`, `password`.
- **Decision**: FIXED — `focusFirstInvalid` w `useSignInForm`; w Edge fokus trafia na `email`, a przy braku samego
  hasła na `password`.
