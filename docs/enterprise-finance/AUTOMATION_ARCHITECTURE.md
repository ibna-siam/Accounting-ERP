# Automation Architecture

`automation_rules` configures deterministic, rule-based triggers (`OVERDUE_INVOICE`, `PAYMENT_DUE`, `BUDGET_THRESHOLD`, `RECONCILIATION_DUE`, `PERIOD_CLOSE`) and actions (`NOTIFY`, `FLAG`, `ESCALATE`). Strictly AI-free (zero LLMs, zero predictive scoring). Designed to pair with existing Redis/BullMQ worker infrastructure (`src/lib/queue/*`).
