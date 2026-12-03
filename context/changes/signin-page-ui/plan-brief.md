# Signin page ui — Plan Brief

> Full plan: `context/changes/signin-page-ui/plan.md`
> Research: `context/changes/signin-page-ui/research.md`

## What & Why

Strona logowania ma pięć problemów: pokazuje w polu błędu dowolny tekst z adresu, nie sygnalizuje wysyłania, jej pola
nie mają fokusu w trybie wysokiego kontrastu, jest po angielsku bez żadnego linku i nie korzysta z tokenów. Naprawiamy
je, a przy okazji siostrzaną stronę ustawiania hasła i wspólne pola formularzy.

## Starting Point

Logowanie to wyspa React z natywnym `POST` i przekierowaniem z `?error=<tekst z Supabase>`. Karta jest skopiowana do
`/auth/set-password`. Tokeny, strażnik literałów i bramka zrzutów istnieją od zmiany `start-page-ui`.

## Desired End State

Logowanie mówi po polsku, a obie strony stoją na wspólnej karcie z linkiem „← Strona główna”. Błąd to jeden z czterech
komunikatów aplikacji, e-mail zostaje w polu, przycisk pokazuje „Logowanie...”, a zalogowany jest odsyłany do swojej
części. Fokus widać także w wysokim kontraście.

## Key Decisions Made

| Decision                | Choice                                                | Why (1 sentence)                                           | Source   |
| ----------------------- | ----------------------------------------------------- | ---------------------------------------------------------- | -------- |
| Zalogowany na logowaniu | Przekierowanie; konto bez roli na `/`                 | Zalogowany nie ma po co widzieć formularza.                | Plan     |
| Wspólne pola            | `FormField` i `ServerError` na tokenach               | Bez tego fokus i literały na logowaniu zostają.            | Research |
| Zakres                  | Także `/auth/set-password`                            | Dzieli kartę, tytuł i przycisk.                            | Research |
| Kolor błędu             | `--destructive` = `red-400`                           | Czytelny na karcie (4,77:1).                               | Research |
| Ramka błędu             | Dzisiejsze tło jako token                             | Wygląd bez zmian i 4,65:1.                                 | Plan     |
| E-mail po błędzie       | Ciasteczko `HttpOnly` na 60 s                         | Nie trafia do adresu, działa bez JavaScriptu.              | Plan     |
| Błąd w adresie          | Kod zamiast tekstu; nieznana wartość nic nie pokazuje | Link nie może włożyć treści w usta aplikacji.              | Plan     |
| Logowanie               | Zostaje natywny `POST`                                | Smoke test i skrypt zrzutów polegają na `302` z `?error=`. | Plan     |
| Zapomniane hasło        | „Nie pamiętasz hasła? Poproś planistę o nowy link.”   | Zgodne z PRD: samodzielnego resetu nie ma.                 | Plan     |
| Wyjście                 | Link pod kartą, bez `AppHeader`                       | Nagłówek proponowałby logowanie na stronie logowania.      | Plan     |

## Scope

**In scope:** C1–C5 na `/auth/signin`; `/auth/set-password` na wspólnej karcie i tokenach; `FormField`, `ServerError`
i przełącznik hasła (zmienia formularze w całej aplikacji); nowe tokeny, strażnik, smoke test, zrzuty i dokumentacja.

**Out of scope:** samodzielny reset hasła i rola administratora; `zod` w trasie logowania; `/dashboard`,
`/access-denied` i literały w pozostałych widokach; zmiany zachowania `set-password`; testy w Firefoksie.

## Architecture / Approach

Czyste funkcje w `src/lib/services/sign-in.ts` (kody, komunikaty, e-mail do zapamiętania, walidacja) i
`signInPageRedirect` w `access.ts`; trasa ustawia kod i ciasteczko, strona je odczytuje i kasuje, formularz trzyma
stan wysyłania w hooku. Wygląd: jeden komponent `AuthCard.astro` i tokeny w `global.css`.

## Phases at a Glance

| Phase                             | What it delivers                                 | Key risk                                      |
| --------------------------------- | ------------------------------------------------ | --------------------------------------------- |
| 1. Punkt odniesienia i tokeny     | Zrzuty „przed”, nowe wartości tokenów            | Zrzuty muszą powstać przed zmianami           |
| 2. Wspólne pola                   | Pola i błąd na tokenach, fokus (C3)              | Zmiana wyglądu w wielu formularzach           |
| 3. Dwa widoki                     | Karta, polskie teksty, `set-password` (C4, C5)   | Smoke test zależy od struktury `set-password` |
| 4. Zachowanie logowania           | Kody, e-mail, ładowanie, przekierowanie (C1, C2) | Ciasteczko i przywracanie strony „Wstecz”     |
| 5. Stany, bramka i zabezpieczenie | Zrzuty „po”, macierz stanów, reguła              | Stan wysyłania trudny do sfotografowania      |

**Prerequisites:** działający lokalny Supabase i `.dev.vars` z jego wartościami; PR #32 scalony (jest).
**Estimated effort:** 2–3 sesje na 5 faz, z ręcznym potwierdzeniem po fazach 2–5.

## Open Risks & Assumptions

- Do końca fazy 4 błąd na polskiej stronie logowania nadal pokazuje angielski tekst z adresu.
- E-mail przez najwyżej 60 s leży w ciasteczku przeglądarki; ciasteczko jest kasowane przy pierwszym odczycie.
- Ręczny przegląd obejmie tylko część formularzy korzystających z `FormField` i `ServerError`.
- Planista, który zapomniał hasła, nadal nie ma drogi w aplikacji.

## Success Criteria (Summary)

- Żaden tekst z adresu nie pojawia się na stronie logowania, a błędne hasło daje polski komunikat z zachowanym
  e-mailem.
- Użytkownik widzi, że logowanie trwa, i widzi fokus w każdym trybie.
- Obie strony i wspólne pola formularzy nie mają literałów i pilnuje tego test w CI.
