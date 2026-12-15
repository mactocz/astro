---
change_id: testing-access-matrix
title: "Kompletna macierz dostępu: testy ról i obiektów (etap 3)"
status: archived
created: 2026-12-14
updated: 2026-12-15
archived_at: 2026-12-15T08:14:41Z
---

## Notes

Otwórz folder zmiany dla etapu 3 z context/foundation/test-plan.md: „Kompletna macierz dostępu”.
Cel etapu: dowieść, że nowy obiekt bez zadeklarowanego dostępu dla każdej roli nie przechodzi.
Pokrywane ryzyka: #4 (pracownik lub konto bez roli czyta albo zmienia cudze dane: zmiany, nieobecności, szkice, statusy wniosków, także wprost przez API bazy).
Planowane typy testów: integration.
Oczekiwana ochrona dla #4: każda rola (anonim, bez roli, pracownik, planista) dostaje dokładnie to, co powinna, a nowy obiekt lub trasa bez zadeklarowanego oczekiwania wywraca test.
Po utworzeniu folderu zaproponuj następne naturalne polecenie w procesie /10x-research → /10x-plan → /10x-implement.
