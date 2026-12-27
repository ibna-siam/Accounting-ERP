# System Architecture

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Architectural Style: Modular Monolith

The platform is architected as a **Modular Monolith** built on **Next.js (App Router), React, and TypeScript**, backed by **Neon PostgreSQL**, **Neon Object Storage**, and **Redis + BullMQ** workers.

```mermaid
flowchart TB
    Client["Next.js React UI (Tailwind CSS, Recharts, Lucide, Zustand, TanStack Query)"]
    WebTier["Vercel: Next.js App Router (Server Actions & Route Handlers)"]
    Auth["Better Auth + Tenant/RBAC Middleware"]
    Modules["25 Domain Modules (src/modules/*) + Zod Validation"]
    Ledger["AccountingPostingService (Single GL Write Boundary)"]
    NeonDB["Neon PostgreSQL (Drizzle ORM + SQL Migrations)"]
    NeonStorage["Neon Object Storage (S3-Compatible Private Buckets)"]
    Redis["Redis (Cache, Rate Limit, BullMQ Broker)"]
    Workers["Railway / Render: Dedicated BullMQ Worker Service"]

    Client --> WebTier
    WebTier --> Auth
    Auth --> Modules
    Modules --> Ledger
    Modules --> NeonDB
    Ledger --> NeonDB
    Modules --> NeonStorage
    Modules --> Redis
    Redis --> Workers
    Workers --> Modules
    Workers --> NeonDB
    Workers --> NeonStorage
```

---

## 2. Technology Stack & Responsibilities

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **UI & Client State** | React, Tailwind CSS, Recharts, Lucide, Zustand, TanStack Query | Custom reusable component library, keyboard-first grids, server-state caching, local grid/form state |
| **Web / API Tier** | Next.js (App Router), TypeScript, Zod | RSC pages, Server Actions for mutations, Route Handlers for REST/webhooks/presigned URLs |
| **Database** | Neon PostgreSQL, Drizzle ORM, Drizzle Kit | ACID transactions, `NUMERIC` fixed-point math, schema & SQL migrations |
| **Object Storage** | Neon Object Storage (S3-compatible) | Private branch-aware buckets for receipts, bill PDFs, generated statements, bank imports |
| **Auth & RBAC** | Better Auth | Session cookies, MFA, Organization & Company memberships, Custom RBAC |
| **Async & Cache** | Redis, BullMQ (Railway or Render) | Recurring invoices/bills, auto-reversing journals, CSV/OFX imports, PDF generation, depreciation runs |

---

## 3. Core Architectural Boundaries

1. **Presentation Layer (`src/app/**`, `src/components/**`):** Zero direct SQL or Drizzle queries. Communicates exclusively via Server Actions / Route Handlers.
2. **Application & Auth Boundary:** Every entry point validates input with **Zod**, authenticates via **Better Auth**, resolves `(userId, organizationId, companyId)`, and enforces **RBAC** before calling any domain service.
3. **Domain Module Layer (`src/modules/<domain>/**`):** Each of the 25 modules owns its schema tables, domain services, and DTOs. Cross-module calls go through exported service interfaces—never direct foreign-table writes.
4. **Ledger Write Boundary (`AccountingPostingService`):** Only `accounting` module's posting service may insert into `journal_entries` and `journal_lines`.
5. **Strict AI Exclusion:** Zero LLM SDKs, zero AI endpoints, zero ML categorization pipelines.
