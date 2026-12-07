# Bramka wizualna: listy planisty (`/employees`, `/shifts`, `/schedules`, `/absences`)

Zrzuty są w `screenshots/after/`, punkt odniesienia sprzed zmiany w `screenshots/before/`. Szerokości: 1280, 768 i 390
(1024 tylko w pomiarze); hover, fokus i stany tylko przy 1280, nagłówek z linkami sekcji przy 390. Przeglądarka: Edge
bez okna.

Listy pokazują nazwiska, e-maile i nieobecności, więc skrypt zapisuje zrzut dopiero po podmianie danych w stronie i po
osobnej kontroli: każdy tekst, który nie jest tekstem aplikacji, jest zmyślony, a każdy adres kończy się na
`@example.com`. Kontrola powtarza się przed każdym zapisem, także po kliknięciu. Strona błędu nie niesie danych i ma
własną kontrolę: dokładnie cztery teksty aplikacji. Zrzuty zależne od lokalnych danych (pracownik bez e-maila, pusty
widok wniosków) powstają tylko wtedy, gdy dane to dają; log przebiegu mówi, które powstały.

## Macierz stanów

| Stan          | Wynik                     | Dowód albo powód                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| default       | pokazany                  | `list-<sekcja>-1280.png`, `list-<sekcja>-768.png`, `list-<sekcja>-390.png` dla `employees`, `shifts`, `schedules` i `absences`. Widok wniosków: `list-absences-requests-1280.png` (w przebiegu fazy 7 pusty, jak `list-absences-requests-empty-1280.png`). Nagłówek z linkami sekcji: `list-nav-390.png` (lista, „Pracownicy” bieżąca), `list-nav-subpage-390.png` (podstrona `/absences/new`, „Nieobecności” bieżąca) |
| hover         | pokazany                  | `list-<sekcja>-hover-add.png` („Dodaj…”: `primary` na 90%, delikatne przyciemnienie; przed zmianą przycisk jaśniał), `list-<sekcja>-hover-row.png` (pierwszy link wiersza: `link-hover` i podkreślenie)                                                                                                                                                                                                                |
| focus-visible | pokazany                  | `list-<sekcja>-focus-1..3.png` i `list-<sekcja>-forced-focus-1..3.png`: pierwsze trzy przystanki Tab w `main` (przycisk „Dodaj…” i następne linki), pierścień 3 px z `--ring`, a w `forced-colors` obrys. Strona błędu: `list-error-focus-1..2.png` i `list-error-forced-focus-1..2.png` („Spróbuj ponownie”, „← Strona główna”)                                                                                       |
| disabled      | pokazany                  | `list-employees-invite-disabled-1280.png`: wiersz pracownika bez e-maila, przycisk wyłączony na stałe, z podpowiedzią „Dodaj e-mail pracownika” (zrzut powstaje tylko wtedy, gdy lokalne dane mają takiego pracownika; w przebiegu fazy 7 mieli). Przycisk w trakcie wysyłania, `aria-disabled` i przygaszony: `list-employees-invite-pending-1280.png`                                                                |
| error         | pokazany                  | Strona błędu serwera, osobny przebieg `--only error` przez pośrednik, status 500: `list-error-1280.png`, `list-error-390.png`. Błąd zaproszenia: `list-employees-invite-error-1280.png` (komunikat o limicie wiadomości pod przyciskiem, `text-destructive` z ikoną)                                                                                                                                                   |
| loading       | pokazany                  | `list-employees-invite-pending-1280.png`: „Wysyłanie...”, odpowiedź zawieszona w stronie. Same listy: N/A, bo renderują się w całości na serwerze, a jedyną wyspą jest przycisk zaproszenia                                                                                                                                                                                                                            |
| empty         | pokazany (widok wniosków) | N/A dla czterech list: stan pusty to jeden komponent (`EmptyState`), a lokalnych danych nie wolno usuwać, żeby opróżnić listę. Widok wniosków, gdy żaden wniosek nie czeka: `list-absences-requests-empty-1280.png` (zrzut powstaje tylko wtedy, gdy strona mówi „Nie ma nierozpatrzonych wniosków urlopowych.”; w przebiegu fazy 7 powstał, bo lokalna baza nie miała czekających wniosków)                           |

Hover zmienia: „Dodaj…” z `primary` na `primary` 90% (jak każdy `Button`); link wiersza na `link-hover` z podkreśleniem.
Fokus to pierścień z `--ring` na „Dodaj…” i na linkach wierszy, a w `forced-colors` obrys w kolorze systemu na każdym
przystanku.

Default: cztery listy na wspólnych elementach (`ListHeader`, `EmptyState`, `TableFrame`, klasy z `classes.ts`). Tabela jest
widoczna od `md` (grafiki od `lg`), poniżej są karty; ramka tabeli przewija się w bok zamiast ucinać akcje, a długie
teksty łamią się w komórce. Przyciski zaproszenia w stanach cichych („Resetuj hasło”, „Wyślij ponownie”) są w wariancie
`secondary`: jasnoszara powierzchnia, odróżniona od fioletowego „Zaproś”. Błąd: strona z tytułem „Nie udało się wczytać
strony”, zdaniem o błędzie po stronie serwera i dwoma linkami, bez treści błędu; „Spróbuj ponownie” jest tylko po
żądaniu GET.

Poza macierzą:

- `list-nav-forced-390.png`: nagłówek z linkami sekcji w `forced-colors`, gdzie znika tło bieżącej sekcji; zostaje
  pogrubienie i podkreślenie. Przy 390 px nagłówek ma trzy rzędy (powrót, sekcje, konto), przy 768 i 1280 jeden: widać to
  na zrzutach całych stron.
- Pomiar akcji w ramce: skrypt wypisuje (`measure ...`) szerokość ramki i tabeli, liczbę linków akcji poza ramką i
  przewijanie strony w bok, dla wartości zwykłych i najdłuższych dozwolonych, przy 390, 768, 1024 i 1280 px. W przebiegu
  fazy 7: zero linków akcji poza ramką przy 768, 1024 i 1280 px na czterech listach, także z najdłuższymi wartościami (nazwisko i imię po 100 znaków, e-mail 254 znaki, nazwa zmiany 50,
  etykieta 60), i
  szerokość strony równa szerokości okna przy każdej z czterech szerokości. Tabeli nie ma przy 390 px, a na `/schedules`
  także przy 768 px (od 1024 px tabela, niżej karty).

## Czego bramka nie obejmuje

- Dane na zrzutach są zmyślone, tylko daty, liczby i statusy pochodzą z lokalnej bazy. Zrzuty pokazują układ i długości
  przykładowych wartości, nie prawdziwe teksty.
- Prawdziwie duże zbiory i obcięte listy (100 grafików, 500 nieobecności) nie są na zrzutach; pomiar z najdłuższymi
  wartościami dotyczy kilku wierszy, nie setek.
- Stany zależne od lokalnych danych (pracownik bez e-maila, pusty widok wniosków, noty o wnioskach i kolizjach) są
  pokazane tylko wtedy, gdy lokalne dane je mają.
- Stan wysyłania i błąd zaproszenia są wymuszone w przeglądarce (podstawiony `fetch`), a blokada w sieci nie pozwala
  wysłać żadnego zaproszenia. Komunikatu sukcesu nie ma na zrzutach, bo zawiera adres pracownika.
- Strona błędu jest wymuszona pośrednikiem (`scripts/failing-supabase-proxy.mjs`: odczyty `/rest/v1/*` dają 500), nie
  prawdziwą awarią, i sfotografowana na `/absences`; pozostałe listy i jedna podstrona odpowiadają tak samo (krok 6.4).
  Przypadku, w którym zawodzi sama strona błędu (Astro odpowiada wtedy pustą odpowiedzią), nie ma.
- Zrzuty pochodzą z `npm run preview` (workerd), nie z wdrożonego Workera na Cloudflare.
- Tylko Edge (Chromium); Firefox i Safari nie były sprawdzane, czytniki ekranu też nie. Nazwy dostępne linków i
  `aria-current` pilnuje smoke test, a nie odsłuch.
- Fokus linków sekcji w nagłówku nie ma osobnych zrzutów: używają tej samej klasy co reszta nagłówka, której fokus jest w
  zestawie `start`.
- `ScheduleNotice` na `/my-schedule` i trzech stronach grafiku oraz `InviteButton` na `/employees/[id]` nie mają zrzutów;
  podstrony, formularze i panel są poza zakresem zmiany.
- Otwarta obserwacja bez decyzji autora: komunikat błędu pod przyciskiem zaproszenia poszerza kolumnę „Konto” i
  przesuwa pozostałe kolumny (widać to na `list-employees-invite-error-1280.png`), tak jak przed zmianą. Nie
  naprawiono jej.

## Jak powtórzyć

1. `npm run build`, potem `npm run preview`.
2. Ustaw `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` wartościami lokalnego stacku (`npx supabase status -o env`) i
   uruchom `node scripts/start-page-shots.mjs --only lists --out context/changes/planner-lists-ui/screenshots/after`.
   Skrypt kończy się błędem i nie zapisuje zrzutu, gdy na stronie zostaje tekst spoza aplikacji.
3. Stan błędu: `npm run build`; w `dist/server/.dev.vars` (kopia, którą czyta `preview`) zmień `SUPABASE_URL` na
   `http://127.0.0.1:54399`; uruchom `node scripts/failing-supabase-proxy.mjs` i `npm run preview`. Skrypt zrzutów
   uruchom z `SUPABASE_URL` prawdziwego stacku (konto planisty powstaje tam, a logowanie przechodzi przez pośrednik):
   `node scripts/start-page-shots.mjs --only error --out context/changes/planner-lists-ui/screenshots/after`.
4. Zatrzymaj pośrednik i `preview`, a w `dist/server/.dev.vars` przywróć poprzednią linię `SUPABASE_URL` (albo zbuduj od
   nowa). Do tego czasu `preview` i smoke test widzą bazę, która zawodzi.
