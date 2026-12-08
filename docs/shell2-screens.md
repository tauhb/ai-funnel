# Rules for revamped screens (shell v2, AI Funnel)

Every screen rebuilt for the new frame follows these. They are what the owner approved; a screen that breaks one is not done.

## Keep every feature
A revamp rearranges, it never removes. Before changing a screen, list what it can do today (buttons, tabs, menus, fields,
shortcuts) and check the list off on the new screen. Rarely used actions may move into a "⋯" menu or a collapsible section.

## Airy
- At most 3 main blocks on a screen; tables show at most 5 columns by default (more behind a "+" column picker).
- Little text: short labels, no explanatory paragraphs on the screen itself.
- Look at your own screenshots (light, dark, 390 px phone) – passing a checker is not enough.

## Follows the look chosen in Cài đặt → Giao diện
People pick a theme (about 20), light/dark, an accent colour, font size, density, corners and typeface; agencies can set
and lock these for their clients. Ngọc is the default of the new frame. Every screen must follow all of it:
- Colours only through the theme's variables: `--bg --panel --text --muted --line --brand --brand-text --brand-soft
  --on-brand --green --red --yellow --side --side-text` and the frame's `--s2-raised --s2-active --s2-control --s2-hue
  --s2-hue-soft --s2-shadow --s2-scrim` (web/src/shell2/shell2.css). A new shade is mixed from them:
  `color-mix(in srgb, var(--text) 6%, var(--panel))`, or turned from the accent: `oklch(from var(--brand) 0.6 0.13 calc(h + 60))`
  (see the stage pills `.ct-p0 … .ct-p5`).
- Type sizes relative to the chosen size: `font-size: calc(var(--fs) * 0.93)`, never `px`.
- Controls grow with the font and density: `min-height`, not a fixed `height`, on inputs, selects and buttons that hold text.
- No `#hex`, `rgb()`, `hsl()` or px font sizes in web/src/shell2 – tests/shell2-theme.test.ts fails on them.
- Check every screen in at least three looks: Ngọc (default), one other light theme with "Lớn" font size (e.g. Cát),
  one dark theme with an own accent (e.g. Cà tím + a pink accent). `PATCH /api/appearance {theme, mode, accent, font}`
  switches the look of the test login.

## Vietnamese
- All text in Vietnamese with full diacritics. German text found on the way is translated at once.
- Contact names: always `contactName` (server/services/contacts.ts) or `personName` (server/services/person-name.ts),
  which read family name first in Vietnamese. Never join `first_name` and `last_name` yourself.
  In the browser, split a typed full name with `splitVietName` (web/src/shell2/customers-model.ts).
- Money in VND without decimals; dates dd/mm.

## Work
- Each screen in its own files where it can (own CSS file in web/src/shell2 if the screen needs many rules) so parallel
  work does not collide; shared files (shell2.css, nav2.ts) only for small additions.
- Run only the tests of what you touched, plus tests/shell2-theme.test.ts; the full suite at most once.
- Commit when the screen is done; never push.
