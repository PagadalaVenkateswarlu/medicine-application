# Venkateswara Medical Store Engineering Rules

## Technology Stack

- Frontend: React 19 + Vite + Tailwind + lucide-react.
- Backend: FastAPI + SQLAlchemy + PostgreSQL.
- PostgreSQL runtime role: `app_runtime`.
- Use PostgreSQL Row-Level Security (RLS) for tenant isolation.

## Theme and Design Tokens

- `--color-primary:#0f766e`
- `--color-bg:#f8fafc`
- `--color-surface:#ffffff`
- `--color-border:#e2e8f0`
- `--color-success:#15803d`
- `--color-warning:#b45309`
- `--color-danger:#b91c1c`

## Alignment and Components

- Cards use `p-4 md:p-6 rounded-xl border border-slate-200 bg-white`.
- Secondary buttons use `h-10`.
- Primary buttons use `h-11`.
- Lucide icons use `w-4 h-4` (16px).
- Limit each card to a maximum of one primary button.
- Use `tabular-nums` on all prices, GST values, quantities, and expiry dates.

## Security and Compliance

- Preserve the `app.user_id` PostgreSQL RLS context.
- Preserve KMS encryption.
- Preserve CDSCO recall alerts.
- Preserve Schedule X blocking behavior.
- Never put mock data in production routes.
