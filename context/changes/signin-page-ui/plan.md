# Signin page ui Implementation Plan

## Overview

Strony `/auth/signin` i `/auth/set-password` przechodzą na tokeny i wspólną kartę, logowanie mówi po polsku, pokazuje
własne komunikaty zamiast tekstu z adresu, pamięta wpisany e-mail po nieudanej próbie i ma działający stan wysyłania.
Zalogowany nie widzi formularza logowania. Wspólne `FormField` i `ServerError` dostają tokeny i widoczny fokus w
trybie wysokiego kontrastu.

Zarzuty C1–C5 pochodzą z `research.md`: C1 i C2 → faza 4, C3 → faza 2, C4 → faza 3, C5 → fazy 1–3.

## Current State Analysis

- `src/pages/auth/signin.astro:5,14` pokazuje w polu błędu to, co stoi w `?error=`; `src/pages/api/auth/signin.ts:12,17`
  wkłada tam angielski tekst z Supabase.
- `src/components/auth/SubmitButton.tsx:12` używa `useFormStatus`, który przy natywnym `POST`
  (`SignInForm.tsx:43`) nigdy nie daje `pending`.
- `src/components/auth/FormField.tsx:6` ma `focus:outline-none` i pierścień, więc w `forced-colors` pole nie pokazuje
  fokusu. `FormField` importuje 6 innych komponentów, `ServerError` 11.
- Strona logowania jest po angielsku (`signin.astro:8-12`, `lang="en"`) i nie ma żadnego linku.
- Karta i tytuł są skopiowane między `signin.astro:10-11` a `set-password.astro:20,23`.
- `--destructive` (`src/styles/global.css`) ma wartość z jasnego motywu: 2,89:1 na karcie.
- Middleware przekierowuje z sesją tylko z `/` (`src/middleware.ts`, `startPageRedirect`).

## Desired End State

- Anonim na `/auth/signin` widzi po polsku kartę „Zaloguj się”, zdanie o zapomnianym haśle i link „← Strona główna”.
- Nieudane logowanie wraca z jednym z czterech polskich komunikatów, z wpisanym e-mailem; tekst z adresu nie trafia na
  stronę.
- Po wysłaniu przycisk pokazuje „Logowanie...” i jest wyłączony.
- Zalogowany z `/auth/signin` trafia na `/planner`, `/my-schedule` albo (bez roli) na `/`.
- `/auth/set-password` wygląda jak logowanie (ta sama karta), bez literałów.
- Fokus pól i przełącznika hasła jest widoczny także w `forced-colors`.
- Strażnik literałów obejmuje obie strony i ich komponenty; test, smoke i bramka wizualna przechodzą.

### Key Discoveries:

- Kontrakt `302 /auth/signin?error=…` po błędnym haśle jest w `scripts/smoke.mjs:11200,12611` i
  `scripts/start-page-shots.mjs:125`: zostaje, zmienia się tylko wartość parametru.
- `Astro.cookies.delete` wysyła wartość `deleted` z `Expires` i bez `Max-Age`
  (`node_modules/astro/dist/core/cookies/cookies.js:46-55`), a słoik smoke testu usuwa ciasteczko tylko przy
  `Max-Age=0` (`scripts/smoke.mjs:125-133`).
- `src/lib/ui-guard.test.ts` sprawdza, że źródło zawiera `---`, czego plik `.tsx` nie ma.
- Strażnik łapie w `FormField.tsx:6` także `[color-scheme:dark]`; Tailwind 4.3.3 ma `scheme-dark`.
- `red-400` na karcie (biel 10%) ma 4,77:1; w dzisiejszej ramce błędu (`red-900` 30%) 4,65:1; w ramce
  `destructive/10` 4,20:1, czyli poniżej progu.
- Smoke sprawdza na `set-password` strukturę (`data-set-password-form`, `autocomplete="new-password"`,
  `id="password-rules"`, „Link jest nieprawidłowy”), nie klasy (`scripts/smoke.mjs:2218-2224,2307-2321`).
- Wzorzec stanu wysyłania w repozytorium: `useSetPasswordForm` (`src/components/hooks/useSetPasswordForm.ts`).

## What We're NOT Doing

- Samodzielnego resetu hasła ani roli administratora.
- Walidacji `zod` w trasie logowania (obserwacja z badania, nie sprawa UI).
- Tłumaczenia ani tokenów na `/dashboard` i `/access-denied`, literałów w pozostałych widokach.
- `AppHeader` na stronach logowania.
- Zmian w zachowaniu `set-password` (tylko wygląd i link „← Strona główna”).
- Przenoszenia `FormField` i `ServerError` z `components/auth`.
- Zmiany nazwy `scripts/start-page-shots.mjs`, usuwania bloku `.dark`.
- Zarządzania fokusem po nieudanym logowaniu; automatycznych testów w Firefoksie.

## Implementation Approach

Kolejność z `/10x-ui`: punkt odniesienia i tokeny, wspólne komponenty, widoki, zachowanie, stany i zabezpieczenie.
Logowanie zostaje natywnym `POST`: działa bez JavaScriptu i nie zmienia kontraktu, na którym stoją smoke test i skrypt
zrzutów. E-mail po błędzie wraca przez krótkotrwałe ciasteczko, a nie przez adres. Reguły (kody, komunikaty, e-mail do
zapamiętania, cel przekierowania) są czystymi funkcjami z testami.

## Critical Implementation Details

- **Kolejność:** zrzuty „przed” muszą powstać, zanim zmieni się `global.css`, widok lub komponent.
- **Ciasteczko:** usuwaj je ustawieniem pustej wartości z `Max-Age=0` i tą samą ścieżką, nie przez `cookies.delete`;
  strona wstawia w pole tylko wartość o kształcie adresu e-mail.
- **Stan wysyłania:** ustawiany w obsłudze `submit` bez `preventDefault` dla poprawnych danych i zerowany przy
  `pageshow` z `persisted`, bo „Wstecz” może przywrócić stronę z wyłączonym przyciskiem.
- **Środowisko:** `.dev.vars` w tym worktree dostaje wyłącznie wartości z `npx supabase status -o env`. Nie kopiuj
  plików z głównego checkoutu (wskazują na hostowany Supabase), nie uruchamiaj `supabase db reset` ani `supabase
stop`. Build kopiuje `.dev.vars` do `dist/server/`. Serwer uruchomiony przez agenta odłącza się w tło: zatrzymaj go
  po właścicielu portu 4321, po sprawdzeniu, że to własny proces.
- **Zrzuty w repozytorium:** bez stron z danymi pracowników.

## Phase 1: Punkt odniesienia i tokeny

### Overview

Zrzuty stanu wyjściowego i nowe wartości tokenów. Wygląd żadnej strony się nie zmienia.

### Changes Required:

#### 1. Skrypt zrzutów

**File**: `scripts/start-page-shots.mjs`

**Intent**: Ta sama bramka obejmuje strony logowania i formularz planisty, na który wpływa `FormField`.

**Contract**: Nowy argument `--only start|auth` (domyślnie oba zestawy). `open` przyjmuje oczekiwany status (domyślnie
200). Zrzuty fokusu i hover działają dla podanej ścieżki, nie tylko `/`. Elementy wybiera po `#email`, `#password`,
`#passwordRepeat`, `button[type=submit]` i kolejności Tab, nie po tekście. Zestaw `auth`:

| Nazwa                                               | Konto    | Strona i stan                                                               | Szerokość  |
| --------------------------------------------------- | -------- | --------------------------------------------------------------------------- | ---------- |
| `signin-default`                                    | brak     | `/auth/signin`                                                              | 1280 i 390 |
| `signin-validation`                                 | brak     | wysłanie pustego formularza                                                 | 1280       |
| `signin-error`                                      | brak     | `/auth/signin?error=invalid_credentials`                                    | 1280 i 390 |
| `signin-loading`                                    | brak     | wypełniony formularz, wysłanie zatrzymane przez `preventDefault` w oknie    | 1280       |
| `signin-focus-N`, `signin-hover-N`                  | brak     | każdy przystanek Tab, każdy link i przycisk                                 | 1280       |
| `signin-forced-focus-N`                             | brak     | to samo z emulacją `forced-colors`                                          | 1280       |
| `setpassword-default`                               | brak     | `/auth/set-password?token_hash=shots&type=invite` (otwarcie nic nie zużywa) | 1280 i 390 |
| `setpassword-rules`                                 | brak     | wpisane hasło i inne powtórzenie                                            | 1280       |
| `setpassword-signedin`                              | bez roli | ten sam adres, z ostrzeżeniem o sesji                                       | 1280       |
| `setpassword-invalid`                               | brak     | `/auth/set-password?type=invite` (status 400)                               | 1280       |
| `setpassword-focus-N`, `setpassword-forced-focus-N` | brak     | każdy przystanek Tab, bez i z `forced-colors`                               | 1280       |
| `planner-shift-form`                                | planista | `/shifts/new`                                                               | 1280 i 390 |
| `planner-shift-form-errors`                         | planista | `/shifts/new` po wysłaniu pustego formularza                                | 1280       |

Dla każdego przystanku fokusu skrypt wypisuje `outline` i `box-shadow`.

#### 2. Zrzuty „przed”

**File**: `context/changes/signin-page-ui/screenshots/before/`

**Intent**: Punkt odniesienia zrobiony na niezmienionym kodzie.

**Contract**: Wszystkie pozycje zestawu `auth`.

#### 3. Tokeny

**File**: `src/styles/global.css`, `context/changes/signin-page-ui/tokens.md`

**Intent**: Role, których brakuje stronom logowania i błędom, z wartościami zapisanymi w repozytorium.

**Contract**: W `:root` (blok `.dark` bez zmian), z komentarzem wskazującym `tokens.md` tej zmiany; nowe nazwy
publikowane w `@theme inline` jako `--color-*`.

| Token                    | Wartość                           | Skąd                                |
| ------------------------ | --------------------------------- | ----------------------------------- |
| `--destructive` (zmiana) | `oklch(70.4% 0.191 22.216)`       | `red-400`                           |
| `--destructive-surface`  | `oklch(39.6% 0.141 25.723 / 30%)` | dzisiejsze tło błędu, `red-900` 30% |
| `--success`              | `oklch(87.1% 0.15 154.449)`       | `green-300`                         |
| `--warning`              | `oklch(87.9% 0.169 91.605)`       | `amber-300`                         |
| `--warning-foreground`   | `oklch(96.2% 0.059 95.617)`       | `amber-100`                         |

`tokens.md` zawiera tę tabelę.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/before/` są zrzuty wszystkich pozycji zestawu `auth`
- Anonimowe zrzuty po zmianie tokenów są piksel w piksel takie jak „przed”

---

## Phase 2: Wspólne pola

### Overview

Pole formularza, błąd serwera i przełącznik hasła czytają tokeny i pokazują fokus w `forced-colors` (C3, część C5).
Zmienia to wygląd formularzy w całej aplikacji.

### Changes Required:

#### 1. Pole formularza

**File**: `src/components/auth/FormField.tsx`

**Intent**: Jedno pole dla całej aplikacji na tokenach, z widocznym fokusem w każdym trybie.

**Contract**: Props bez zmian. Pole: `bg-secondary text-foreground placeholder:text-muted-foreground scheme-dark`,
ramka `border-input`, fokus `focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring`; z błędem
`border-destructive/60` i `ring-destructive`. Etykieta i ikona `text-muted-foreground`, błąd pola `text-destructive`,
tylko do odczytu `bg-muted text-muted-foreground`. Z `endContent` pole ma prawy odstęp, żeby tekst nie wchodził pod
przycisk.

#### 2. Błąd serwera

**File**: `src/components/auth/ServerError.tsx`

**Intent**: Ten sam wygląd błędu na tokenach.

**Contract**: `border-destructive/30 bg-destructive-surface text-destructive`; `role="alert"` i ikona zostają.

#### 3. Przełącznik hasła

**File**: `src/components/auth/PasswordToggle.tsx`

**Intent**: Widoczny fokus i większy cel dotyku.

**Contract**: Pole przycisku co najmniej 24×24 px, `text-muted-foreground hover:text-foreground`, pierścień
`focus-visible` z `--ring` i `focus-visible:outline-hidden`.

#### 4. Strażnik

**File**: `src/lib/ui-guard.test.ts`

**Intent**: Pilnować przepisanych komponentów i przyjmować pliki `.tsx`.

**Contract**: Na liście dochodzą `FormField.tsx`, `ServerError.tsx`, `PasswordToggle.tsx`. Asercja, że import coś
przyniósł, nie wymaga `---` (np. sprawdza obecność `import`).

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- Strażnik z trzema nowymi plikami przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta)
- Skrypt zrzutów raportuje w `forced-colors` obrys na polach i przełączniku hasła
- `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview`

#### Manual Verification:

- Formularze planisty (np. dodawanie zmiany i edycja pracownika) wyglądają poprawnie, także z błędami pól
- Fokus klawiatury na polach i przełączniku hasła jest dobrze widoczny

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 3: Dwa widoki

### Overview

Wspólna karta z wyjściem, polskie teksty i `set-password` na tokenach (C4, C5).

### Changes Required:

#### 1. Wspólna karta

**File**: `src/components/auth/AuthCard.astro` (nowy)

**Intent**: Jedna karta dla obu stron zamiast dwóch kopii, z wyjściem na stronę główną.

**Contract**: Prop `title: string`; tło `bg-cosmic`, karta jak dziś na tokenach (`border-border bg-secondary
text-foreground`), `h1` z gradientem `from-title-from to-title-to`, `<slot />`, pod kartą link „← Strona główna” do `/`
z fokusem jak linki `AppHeader`.

#### 2. Strona logowania

**File**: `src/pages/auth/signin.astro`, `src/components/auth/SignInForm.tsx`,
`src/components/auth/SubmitButton.tsx`, `src/components/auth/PasswordToggle.tsx`

**Intent**: Polska strona na wspólnej karcie, która mówi, co zrobić przy zapomnianym haśle.

**Contract**: `Layout` bez `lang` (domyślne `pl`), tytuł „Zaloguj się”. Pola: `autocomplete="username"` i
`"current-password"`. `SubmitButton` używa domyślnego wariantu `Button` (bez nadpisanych kolorów), spinner na tokenach.
Obsługa `?error=` bez zmian do fazy 4. Teksty:

| Miejsce            | Tekst                                                                 |
| ------------------ | --------------------------------------------------------------------- |
| Tytuł i przycisk   | „Zaloguj się”; w trakcie „Logowanie...”                               |
| Etykiety           | „E-mail”, „Hasło”                                                     |
| Podpowiedzi w polu | „adres@firma.pl”, „Twoje hasło”                                       |
| Walidacja          | „Podaj adres e-mail.”, „Podaj poprawny adres e-mail.”, „Podaj hasło.” |
| Przełącznik        | „Pokaż hasło”, „Ukryj hasło”                                          |
| Pod formularzem    | „Nie pamiętasz hasła? Poproś planistę o nowy link.”                   |

#### 3. Ustawianie hasła

**File**: `src/pages/auth/set-password.astro`, `src/components/auth/SetPasswordForm.tsx`

**Intent**: Ta sama karta i tokeny, bez zmiany zachowania.

**Contract**: Obie gałęzie strony w `AuthCard`; ostrzeżenie o sesji `border-warning/40 bg-warning/10
text-warning-foreground`; spełnione reguły i zgodne hasła `text-success`, pozostałe `text-muted-foreground`, za długie
hasło `text-destructive`; przycisk w domyślnym wariancie `Button`. Zostają: `data-set-password-form`,
`autocomplete="new-password"`, `id="password-rules"`, tekst „Link jest nieprawidłowy”, nagłówki `no-store` i
`no-referrer`.

#### 4. Smoke test i strażnik

**File**: `scripts/smoke.mjs`, `src/lib/ui-guard.test.ts`

**Intent**: Zablokować nową treść i brak literałów.

**Contract**: Krok anonimowego `GET /auth/signin` (`smoke.mjs:11100`) oczekuje 200, `lang="pl"`, „Zaloguj się”, „Nie
pamiętasz hasła?”, linku „← Strona główna” do `/` i braku `lang="en"`. Strażnik obejmuje też `AuthCard.astro`,
`signin.astro`, `set-password.astro`, `SignInForm.tsx`, `SubmitButton.tsx` i `SetPasswordForm.tsx`.

### Success Criteria:

#### Automated Verification:

- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- Strażnik na wszystkich plikach obu stron zwraca pustą listę
- `npm run smoke` przechodzi z nowymi oczekiwaniami dla `/auth/signin`

#### Manual Verification:

- `/auth/signin` ma uzgodnione teksty i układ na desktopie i przy 390 px
- `/auth/set-password` (formularz, reguły hasła, ostrzeżenie o sesji, nieprawidłowy link) jest czytelne

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie. Do końca fazy 4 błąd logowania nadal
pokazuje angielski tekst z adresu.

---

## Phase 4: Zachowanie logowania

### Overview

Komunikaty z kodu, zapamiętany e-mail, stan wysyłania i przekierowanie zalogowanych (C1, C2).

### Changes Required:

#### 1. Reguły logowania

**File**: `src/lib/services/sign-in.ts`, `src/lib/services/sign-in.test.ts` (nowe)

**Intent**: Czyste funkcje bez `astro:*`, wspólne dla trasy, strony i formularza.

**Contract**:

- kody `invalid_credentials`, `rate_limited`, `not_configured`, `failed`;
- kod z błędu Auth: `code` `invalid_credentials` → `invalid_credentials`; status 429 lub `over_request_rate_limit` →
  `rate_limited`; reszta → `failed`;
- komunikat z wartości parametru: dla czterech kodów tekst poniżej, dla każdej innej wartości (także tekstu i braku)
  `null`;
- e-mail do zapamiętania: przycięty napis o kształcie adresu, najwyżej 254 znaki, inaczej `null`; ta sama funkcja
  sprawdza wartość odczytaną z ciasteczka;
- walidacja pól formularza (komunikaty z fazy 3);
- nazwa ciasteczka `signin_email` i czas życia 60 s.

| Kod                   | Komunikat                                                  |
| --------------------- | ---------------------------------------------------------- |
| `invalid_credentials` | „Nieprawidłowy e-mail lub hasło.”                          |
| `rate_limited`        | „Za dużo prób logowania. Spróbuj ponownie za kilka minut.” |
| `not_configured`      | „Logowanie jest wyłączone: brak konfiguracji.”             |
| `failed`              | „Nie udało się zalogować. Spróbuj ponownie.”               |

#### 2. Trasa i strona

**File**: `src/pages/api/auth/signin.ts`, `src/pages/auth/signin.astro`

**Intent**: W adresie tylko kod; e-mail wraca poza adresem.

**Contract**: Każda porażka: `302 /auth/signin?error=<kod>` i, gdy e-mail ma kształt adresu, ciasteczko `signin_email`
(`HttpOnly`, `SameSite=Strict`, `Path=/auth/signin`, `Max-Age=60`, `Secure` przy `https`). Brak pól lub inny typ nie
powoduje błędu serwera. Sukces bez zmian (`homePath`). Strona: komunikat wyłącznie z mapy; e-mail z ciasteczka jako
wartość startowa formularza, ciasteczko od razu usuwane; `Cache-Control: no-store`.

#### 3. Formularz

**File**: `src/components/hooks/useSignInForm.ts` (nowy), `src/components/auth/SignInForm.tsx`,
`src/components/auth/SubmitButton.tsx`

**Intent**: Działający stan wysyłania bez rezygnacji z natywnego `POST`.

**Contract**: Hook trzyma pola, błędy pól i `pending`; e-mail startuje od wartości z propsa. Poprawne dane ustawiają
`pending` i pozwalają przeglądarce wysłać formularz; `pageshow` z `persisted` zeruje `pending`. `SubmitButton` dostaje
`pending` jako prop (bez `useFormStatus`), wtedy jest `disabled` i ma „Logowanie...”.

#### 4. Przekierowanie zalogowanych

**File**: `src/lib/services/access.ts`, `src/lib/services/access.test.ts`, `src/middleware.ts`

**Intent**: Zalogowany nie widzi formularza logowania.

**Contract**: `signInPageRedirect(signedIn: boolean, role: Role | null): string | null`: niezalogowany → `null`;
zalogowany → `startPageRedirect(role) ?? "/"`. Middleware stosuje to dla `/auth/signin`, także z ukośnikiem na końcu,
przed renderem strony. `decideAccess`, `homePath` i `startPageRedirect` bez zmian.

#### 5. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Zablokować w CI nowe zachowanie.

**Contract**:

- błędne hasło pracownika (`smoke.mjs:11199`): `location` dokładnie `/auth/signin?error=invalid_credentials` i
  `Set-Cookie` `signin_email`;
- następny `GET` tej strony: komunikat z mapy i `value` pola `email` równe adresowi pracownika; kolejny `GET`: puste
  pole;
- anonim z `?error=<dowolny tekst>`: tekstu nie ma w stronie;
- po zalogowaniu `GET /auth/signin` → 302: pracownik `/my-schedule`, planista `/planner`, konto bez roli `/`.

#### 6. Dokumentacja

**File**: `CLAUDE.md`, `README.md`

**Intent**: Opis zgadza się z zachowaniem.

**Contract**: `CLAUDE.md`: sekcja „Auth flow” opisuje kody błędów, ciasteczko `signin_email` i przekierowanie
zalogowanych; zdanie o smoke teście w „Commands” je wymienia. `README.md`: wiersze tabeli tras dla `/auth/signin` i
logowania.

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi z testami `sign-in.ts` i `signInPageRedirect`
- `npm run lint`, `npx astro check` i `npm run build` przechodzą
- `npm run smoke` przechodzi z nowymi krokami na lokalnym stacku

#### Manual Verification:

- Błędne hasło pokazuje polski komunikat i zostawia wpisany e-mail
- Po wysłaniu przycisk pokazuje „Logowanie...” i jest wyłączony, a po powrocie „Wstecz” znów działa
- Zalogowany wchodzący na `/auth/signin` trafia na swoją część aplikacji

**Implementation Note**: Po tej fazie zatrzymaj się na ręczne potwierdzenie.

---

## Phase 5: Stany, bramka i zabezpieczenie

### Overview

Dowód dla każdego z siedmiu stanów i reguła, która obejmuje nowe pliki.

### Changes Required:

#### 1. Zrzuty „po” i macierz stanów

**File**: `context/changes/signin-page-ui/screenshots/after/`, `context/changes/signin-page-ui/visual-gate.md`

**Intent**: Pokazać końcowy wygląd i każdy stan.

**Contract**: Zestaw `auth` w `after/`. Tabela stanów dla obu stron: stan, wynik, plik zrzutu albo powód N/A.
`default`, `hover`, `focus-visible` (także `forced-colors`), `disabled` i `loading` (wysyłanie) oraz `error` mają
zrzuty; `empty` jest N/A (strony nie czytają danych). Sekcja „Czego bramka nie obejmuje”.

#### 2. Reguła dla agenta

**File**: `CLAUDE.md`

**Intent**: Kolejny agent zna nowe tokeny i listę pilnowanych plików.

**Contract**: Punkt „Design tokens (UI)”: tokeny `destructive`, `destructive-surface`, `success`, `warning`; strony
logowania i pola formularzy są na tokenach i pod strażnikiem; bramka obejmuje zestawy `start` i `auth`.

### Success Criteria:

#### Automated Verification:

- Strażnik oblewa po próbnym dopisaniu literału do widoku logowania (próba cofnięta)
- `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą
- W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A

#### Manual Verification:

- W `visual-gate.md` każdy z siedmiu stanów jest pokazany albo oznaczony N/A z powodem
- Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i zgadza się z tym, czego pilnuje strażnik

**Implementation Note**: Po tej fazie zmiana idzie do `/10x-impl-review`.

---

## Testing Strategy

### Unit Tests:

- `sign-in.ts`: mapowanie błędów Auth na kody, komunikat dla każdego kodu i `null` dla tekstu z adresu, e-mail do
  zapamiętania (kształt, długość, `deleted`, nie-napis), walidacja pól.
- `signInPageRedirect` dla anonima, konta bez roli, pracownika i planisty.
- Strażnik literałów na wszystkich plikach obu stron.

### Integration Tests:

- `npm run smoke`: treść strony logowania, kod błędu i ciasteczko, jednorazowy e-mail, tekst z adresu niewidoczny,
  przekierowania trzech ról, istniejące kroki `set-password` i formularzy.

### Manual Testing Steps:

1. `/auth/signin` bez sesji, desktop i 390 px; Tab przez wszystkie kontrolki, też w trybie wysokiego kontrastu.
2. Błędne hasło: komunikat, e-mail w polu; odświeżenie czyści pole.
3. Poprawne logowanie: „Logowanie...”, cel zależny od roli; „Wstecz” nie zostawia wyłączonego przycisku.
4. `/auth/set-password` z linkiem z zaproszenia i bez tokenu.
5. Formularz planisty z błędami pól.

## Performance Considerations

Bez nowych zależności. Nowy kod po stronie klienta to stan formularza logowania. Zalogowany na `/auth/signin` dostaje
jedną odpowiedź 302.

## Migration Notes

Bez migracji bazy i nowych zmiennych środowiskowych. Stare adresy z tekstem w `?error=` otworzą stronę bez
komunikatu. Wdrożenie jak zwykle (`npx wrangler deploy`).

## References

- Badanie i zarzuty: `context/changes/signin-page-ui/research.md`
- Decyzje i kontekst: `context/changes/signin-page-ui/change.md`
- Poprzednia zmiana (tokeny, strażnik, bramka): `context/changes/start-page-ui/plan.md`
- Wzorzec stanu wysyłania: `src/components/hooks/useSetPasswordForm.ts`
- Wzorzec przekierowania: `src/lib/services/access.ts` (`startPageRedirect`), `src/middleware.ts`
- Reguła o `forced-colors`: `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Punkt odniesienia i tokeny

#### Automated

- [x] 1.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 3b425f3
- [x] 1.2 W `screenshots/before/` są zrzuty wszystkich pozycji zestawu `auth` — 3b425f3
- [x] 1.3 Anonimowe zrzuty po zmianie tokenów są piksel w piksel takie jak „przed” — 3b425f3

### Phase 2: Wspólne pola

#### Automated

- [x] 2.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 52cca77
- [x] 2.2 Strażnik z trzema nowymi plikami przechodzi, a po próbnym dopisaniu literału oblewa (próba cofnięta) — 52cca77
- [x] 2.3 Skrypt zrzutów raportuje w `forced-colors` obrys na polach i przełączniku hasła — 52cca77
- [x] 2.4 `npm run smoke` przechodzi na lokalnym stacku przeciw `npm run preview` — 52cca77

#### Manual

- [x] 2.5 Formularze planisty (np. dodawanie zmiany i edycja pracownika) wyglądają poprawnie, także z błędami pól — 52cca77
- [x] 2.6 Fokus klawiatury na polach i przełączniku hasła jest dobrze widoczny — 52cca77

### Phase 3: Dwa widoki

#### Automated

- [x] 3.1 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — c399105
- [x] 3.2 Strażnik na wszystkich plikach obu stron zwraca pustą listę — c399105
- [x] 3.3 `npm run smoke` przechodzi z nowymi oczekiwaniami dla `/auth/signin` — c399105

#### Manual

- [x] 3.4 `/auth/signin` ma uzgodnione teksty i układ na desktopie i przy 390 px — c399105
- [x] 3.5 `/auth/set-password` (formularz, reguły hasła, ostrzeżenie o sesji, nieprawidłowy link) jest czytelne — c399105

### Phase 4: Zachowanie logowania

#### Automated

- [x] 4.1 `npm test` przechodzi z testami `sign-in.ts` i `signInPageRedirect` — 6fbf69c
- [x] 4.2 `npm run lint`, `npx astro check` i `npm run build` przechodzą — 6fbf69c
- [x] 4.3 `npm run smoke` przechodzi z nowymi krokami na lokalnym stacku — 6fbf69c

#### Manual

- [x] 4.4 Błędne hasło pokazuje polski komunikat i zostawia wpisany e-mail — 6fbf69c
- [x] 4.5 Po wysłaniu przycisk pokazuje „Logowanie...” i jest wyłączony, a po powrocie „Wstecz” znów działa — 6fbf69c
- [x] 4.6 Zalogowany wchodzący na `/auth/signin` trafia na swoją część aplikacji — 6fbf69c

### Phase 5: Stany, bramka i zabezpieczenie

#### Automated

- [x] 5.1 Strażnik oblewa po próbnym dopisaniu literału do widoku logowania (próba cofnięta) — 55674ac
- [x] 5.2 `npm run lint`, `npx astro check`, `npm test` i `npm run build` przechodzą — 55674ac
- [x] 5.3 W `screenshots/after/` są zrzuty wszystkich stanów, które nie są N/A — 55674ac

#### Manual

- [x] 5.4 W `visual-gate.md` każdy z siedmiu stanów jest pokazany albo oznaczony N/A z powodem — 55674ac
- [x] 5.5 Reguła w `CLAUDE.md` stoi poza blokiem 10x-cli i zgadza się z tym, czego pilnuje strażnik — 55674ac
