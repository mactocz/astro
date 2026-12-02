---
change_id: vacation-request
title: Vacation request
status: archived
created: 2026-12-01
updated: 2026-12-02
archived_at: 2026-12-02T08:20:16Z
---

## Notes

- 2026-12-01, po weryfikacji Fazy 3: planista może wniosek tylko usunąć; odrzucenie i akceptacja zostają razem w S-15 (`vacation-decision`), a S-14 nie jest rozszerzane.
- Do rozstrzygnięcia przy planowaniu S-15: czy zdjąć usuwanie nierozpatrzonego wniosku przez planistę, żeby każdy wniosek kończył się decyzją ze śladem (usunięty znika pracownikowi bez słowa „Odrzucona”).
- 2026-12-02, dodatki poza planem (przegląd implementacji, F6), wszystkie zostają:
  - link „Wróć do listy nieobecności” na stronie wniosku;
  - funkcja `formatPendingRequests` z testem (wspólny tekst licznika dla panelu i listy);
  - parametr `isRequest` w `DeleteAbsenceButton` i `RemoveOwnAbsenceButton`;
  - poprawiony komentarz w `useRemoveOwnAbsence`;
  - kroki smoke dla `?requests=true` i `?requests=1&all=1`.
