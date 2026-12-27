# Theme System (Light, Dark & System)

- **FOUC Prevention:** [layout.tsx](file:///d:/Project/Accounting%20ERP/src/app/layout.tsx) declares `<meta name="color-scheme" content="light dark" />` and runs an inline pre-paint script reading `localStorage.getItem('erp-theme')` (default `system`) to set `data-theme="light|dark"` and `style.colorScheme` on `<html>`.
- **Token Switching:** [tokens.css](file:///d:/Project/Accounting%20ERP/src/styles/tokens.css) defines Light tokens on `:root` and Dark overrides on `html[data-theme="dark"]`, ensuring native scrollbars, form controls, Recharts strokes, and surfaces adapt uniformly.
- **State Persistence:** Managed by Zustand (`useUiStore.setTheme` in [ui-store.ts](file:///d:/Project/Accounting%20ERP/src/lib/stores/ui-store.ts)), accessible from both the Header theme switcher and `/admin/settings`.
