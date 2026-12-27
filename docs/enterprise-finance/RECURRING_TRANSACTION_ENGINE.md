# Recurring Transaction Engine (Workstream D)

`recurring_schedules` supports `DAILY`, `WEEKLY`, `MONTHLY`, `QUARTERLY`, and `YEARLY` schedules with custom `interval_count`, start/end dates, pause/resume/cancel, and retry metadata. `executeRecurringScheduleOnce()` enforces deterministic idempotency keys (`rec-{scheduleId}-{runDate}`) and queues `DRAFT` records without bypassing approval or accounting posting controls.
