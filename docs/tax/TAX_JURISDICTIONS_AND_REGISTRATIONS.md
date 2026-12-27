# Tax Jurisdictions & Registrations

## 1. Overview

`tax_jurisdictions` allows a company to operate under zero, one, or multiple tax registrations across jurisdictions without assuming every company is VAT-registered.

## 2. Supported Fields & Controls

- **Identification:** Company-unique `code` (normalized uppercase), `name`, `country_code`, optional `region_name`, and `authority_name`.
- **Registration Type:** `VAT`, `GST`, `SALES_TAX`, `CONSUMPTION_TAX`, `WITHHOLDING`, or `OTHER`.
- **Sensitive Identifiers:** `tax_id_number` and `registration_number`. On read via `listTaxJurisdictions`, `maskTaxId()` masks all leading characters except the trailing 4 digits (`*******6789`).
- **Effective Lifecycle:** `effective_from`, optional `effective_to` (validated `effective_to >= effective_from`), `reporting_frequency` (`MONTHLY`, `QUARTERLY`, `ANNUAL`, `CUSTOM`), and `status`.
- **Company-Scoped GL Account Mapping:** Optional `output_tax_account_id`, `input_tax_account_id`, `withholding_payable_account_id`, and `withholding_receivable_account_id`, each verified as an `ACTIVE`, postable account belonging to the same `companyId`.
