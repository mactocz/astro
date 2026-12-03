# Lessons Learned

> Append-only register of recurring rules and patterns. Re-read at start by /10x-frame, /10x-research, /10x-plan, /10x-plan-review, /10x-implement, /10x-impl-review.

## Fokus widoczny także w forced-colors

- **Context**: src/components/ui/button.tsx:8, src/components/Welcome.astro:47 (kontrolki, których fokus rysuje pierścień Tailwind)
- **Problem**: `outline-none` gasi obrys, a pierścień fokusu to `box-shadow`, który tryb forced-colors usuwa. Przycisk nie pokazuje wtedy żadnego fokusu.
- **Rule**: Nie używaj `outline-none` na kontrolce z fokusem rysowanym przez ring. Użyj `focus-visible:outline-hidden` i sprawdź fokus z emulacją forced-colors.
- **Applies to**: plan, implement, impl-review
