# Responsive Design Strategy

- **Breakpoints (Tailwind CSS):** Mobile (`< 640px`), Tablet (`640px–1023px`), Laptop/Desktop (`1024px+`), Wide (`1280px+`).
- **Navigation Adaptation:** Persistent collapsible sidebar on `lg+` (`252px` expanded / `68px` collapsed); slide-over drawer (`72` width, backdrop) on `< lg`.
- **Dashboard Grids:** KPI StatCards scale `1 → 2 (sm) → 4 (xl)` columns; Charts scale `1 → 3 (lg)` columns; Operations + Summaries scale `1 → 3 (xl)` columns.
- **Tables & Forms:** Financial `DataTable` wraps in `overflow-x-auto` to preserve right-aligned column readability on narrow viewports without truncating monetary figures; `FormSection` adapts `1 → 2 (md)` columns.
