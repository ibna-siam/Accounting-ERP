# Contact Database Schema

**Schema Source:** [contacts.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/contacts.ts)  
**Local Migration:** [0002_legal_queen_noir.sql](file:///d:/Project/Accounting%20ERP/drizzle/migrations/0002_legal_queen_noir.sql) *(Generated locally; awaiting explicit approval before applying to Neon)*

- **6 New Tables:**
  1. `contacts` (31 columns, 6 indexes, FKs to `companies.id`, `accounts.id`, `user.id`)
  2. `contact_roles` (`UNIQUE (contact_id, role)`, index `(company_id, role)`)
  3. `contact_addresses` (index `(company_id, contact_id)`)
  4. `contact_people` (index `(company_id, contact_id)`)
  5. `contact_tags` (`UNIQUE (company_id, slug)`)
  6. `contact_tag_assignments` (`UNIQUE (contact_id, tag_id)`, index `(company_id, tag_id)`)
- **Schema Dependency:** References `companies.id` (Phase 4) and `accounts.id` (Phase 5, already verified live in Neon via `get_database_tables`).
