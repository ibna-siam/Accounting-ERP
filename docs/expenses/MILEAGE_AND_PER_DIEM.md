# Mileage & Per-Diem Claims

## 1. Policy-Driven Deterministic Calculation

No statutory or country-specific reimbursement rates are hardcoded.

- **Mileage (`lineType: "MILEAGE"`):**
  - Uses explicit `expense_policies.mileage_rate_per_unit` and `mileage_unit` (`KM` or `MILE`).
  - `amount = round4(distance * ratePerUnit)` via `decimal.js`.
  - Stores `mileage_start_location`, `mileage_end_location`, `mileage_distance`, and `mileage_rate_snapshot`.
- **Per-Diem (`lineType: "PER_DIEM"`):**
  - Uses explicit `expense_policies.per_diem_daily_rate`.
  - `amount = round4(eligibleDays * dailyRate)` via `decimal.js`.
  - Stores `per_diem_start_date`, `per_diem_end_date`, `per_diem_days`, and `per_diem_rate_snapshot`.
- Snapshots preserve exact historical calculations even if policy rates change later.
