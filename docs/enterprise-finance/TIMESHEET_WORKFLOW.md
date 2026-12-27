# Timesheet Workflow

Employees log billable/non-billable hours against projects/tasks (`0 < hours <= 24`). `calculateTimesheetAmounts()` derives exact `billableAmount` and `laborCostAmount`. Approval transitions `SUBMITTED → APPROVED / REJECTED`.
