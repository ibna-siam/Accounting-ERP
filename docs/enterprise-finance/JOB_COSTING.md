# Job Costing

`calculateProjectProfitability()` computes deterministically from approved timesheets and `project_cost_entries`:
- Total Actual Cost = Direct Labor + Direct Material + Direct Expenses + Overhead
- Gross Profit = Revenue − Total Actual Cost
- Margin % = `(Gross Profit / Revenue) × 100`
- Cost-to-Complete = `max(0, Estimated Cost − Total Actual Cost)`
- Budget Variance = `Budget Amount − Total Actual Cost`
