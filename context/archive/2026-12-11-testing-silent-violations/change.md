---
change_id: testing-silent-violations
title: "Naruszenie nie znika po cichu: testy reguł i odczytów (etap 2)"
status: archived
created: 2026-12-11
updated: 2026-12-14
archived_at: 2026-12-14T07:30:34Z
---

## Notes

Otwórz folder zmiany dla etapu 2 wdrożenia z context/foundation/test-plan.md: „Naruszenie nie znika po cichu”.
Pokryte ryzyka: #2 (naruszenie reguł czasu pracy nie jest pokazane albo ma złą wagę i grafik daje się zatwierdzić), #3 (odczyt z bazy zawodzi lub jest obcięty, a aplikacja mówi „nic nie ma” zamiast „nie sprawdzono”). Planowane typy testów: unit + integration.
Intencja odpowiedzi na ryzyka:
- #2: przypadki z context/foundation/work-time-rules.md i US-01 (progi, północ, święta, krawędzie nieobecności) dają właściwe wskazanie i wagę, a krytyczne blokuje zatwierdzenie.
- #3: gdy odczyt zasilający werdykt zawiedzie lub jest niepełny, użytkownik widzi „nie sprawdzono” albo błąd, a nieodwracalna akcja jest zablokowana.
Po utworzeniu folderu stosuj regułę kontynuacji dalszego procesu.
