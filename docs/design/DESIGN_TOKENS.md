# Design Tokens

**Source of Truth:** [tokens.css](file:///d:/Project/Accounting%20ERP/src/styles/tokens.css) and [globals.css](file:///d:/Project/Accounting%20ERP/src/app/globals.css).

## 1. Color Tokens
- **Brand:** `--brand-primary` (`#4F6DF5` Light / `#6D87FF` Dark), `--brand-primary-hover`, `--brand-primary-soft`, `--brand-secondary` (`#7C5CFC` Light / `#A78BFA` Dark), `--brand-accent`.
- **Surfaces:** `--bg-canvas` (`#EEF2F8` Light / `#0B0F19` Dark), `--bg-surface`, `--bg-elevated`, `--bg-subtle`, `--bg-hover`.
- **Borders:** `--border-subtle`, `--border-strong`.
- **Typography:** `--text-primary`, `--text-secondary`, `--text-muted`, `--text-inverse`.
- **Semantic Status:** `--status-success`, `--status-warning`, `--status-danger`, `--status-info` (each with a pastel `-soft` background token).
- **Charts:** `--chart-income`, `--chart-expense`, `--chart-profit`, `--chart-grid`.

## 2. Typography, Radius, Elevation & Motion
- **Font Families:** `--font-sans` (`Inter`, `Segoe UI`, `system-ui`), `--font-mono` (`JetBrains Mono`, `ui-monospace`, `Consolas`).
- **Numeric Convention:** `.tabular-nums` (`font-variant-numeric: tabular-nums`) applied to all amounts, dates, and pagination counters.
- **Radii:** `--radius-xs` (`6px`), `--radius-sm` (`8px`), `--radius-md` (`12px`), `--radius-lg` (`16px`), `--radius-xl` (`20px`).
- **Shadows & Focus:** Soft diffused `--shadow-sm`, `--shadow-md`, `--shadow-lg`, and high-contrast `--focus-ring`.
- **Motion:** `--duration-fast` (`140ms`), `--duration-normal` (`220ms`), `--duration-slow` (`320ms`), `--ease-standard`.
