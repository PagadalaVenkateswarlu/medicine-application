# CSS Consolidation Plan (non-destructive)

Current state:

| File | Lines | Notes |
| --- | --- | --- |
| `src/Storefront.css` | ~17,000 | Customer storefront styles. |
| `src/VisualPolish.css` | ~6,200 | Overrides/patches layered on top; contains 2 `:root` blocks and repeated selectors. |
| `src/App.css` | ~2,600 | Owner/staff workspace styles. |
| `src/styles/tokens.css` | ~260 | Canonical design tokens (11 `:root` blocks). |
| `src/styles/visual-consistency.css` | ~690 | Shared consistency layer. |

Why this was NOT refactored in the current pass:

- `src/lib/designTokens.test.js`, `src/lib/responsiveAccessibility.test.js`, and
  `src/lib/threeVariantShell.test.js` read these exact files and assert on specific
  token declarations, selectors, and ordering. Moving rules would break the guards
  and risk visual regressions across the three shells.
- `VisualPolish.css` is imported last in `src/main.jsx` and intentionally overrides
  earlier files; reordering or splitting it changes the cascade.

Recommended follow-up (each step verified with `npm run test:demo` and a visual check):

1. Extract duplicated selectors within `VisualPolish.css` (e.g. repeated
   `#root .app-shell .palette-menu`, `#root .app-shell .sidebar`) into single blocks.
2. Move remaining `:root` variable declarations in `VisualPolish.css` into
   `src/styles/tokens.css` (keeping aliases resolving through canonical tokens).
3. Split `Storefront.css` into `storefront/` part files (layout, catalog, cart,
   modals, care hub) and import them in order from `Storefront.css`.
4. Split `App.css` into `workspace/` part files (shell, inventory, sales, bills,
   orders, privacy).
5. Only after the above, add a CSS budget check to `scripts/build-production.mjs`.
