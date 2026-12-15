---
change_id: testing-quality-gates
title: "Bramki jakości: CI, commit i wdrożenie (etap 4)"
status: archived
created: 2026-12-15
updated: 2026-12-15
archived_at: 2026-12-15T13:00:15Z
---

## Notes

Open a change folder for rollout Phase 4 of context/foundation/test-plan.md: "Bramki jakości".
Risks covered: #5, cross-cutting. Test types planned: gates.
Risk response intent: #5 — brakująca migracja zatrzymuje wydanie, zanim zobaczą je użytkownicy; „zielone CI to działająca produkcja” trzeba zakwestionować, bo CI ma świeżą bazę ze wszystkimi migracjami. Bramka ma być tylko do odczytu, przed wdrożeniem, plus lista ręcznych sprawdzeń po nim; nie smoke test na produkcji i nie lokalna konfiguracja jako dowód.
Cross-cutting scope from §5: e2e siatki obsadzania w CI (dziś tylko lokalnie), pre-commit z lint-staged (hook nie jest zainstalowany), bramka migracji przed wdrożeniem, ręczne sprawdzenie po wdrożeniu (różnice ustawień hostowanego projektu: uprawnienia domyślne, Data API, `pg_graphql`, buckety).
After creating the folder, follow the downstream continuation rule.
