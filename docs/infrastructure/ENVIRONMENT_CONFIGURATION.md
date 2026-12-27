# Environment Configuration

**Template:** [.env.example](file:///d:/Project/Accounting%20ERP/.env.example)  
**Validator:** [server.ts](file:///d:/Project/Accounting%20ERP/src/lib/env/server.ts)  
**Git Protection:** [.gitignore](file:///d:/Project/Accounting%20ERP/.gitignore) ignores `.env`, `.env.local`, and `.env.*.local`.

| Variable | Required For | Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | All | `development` \| `test` \| `production` |
| `APP_URL` | App / Auth | Base URL (e.g., `http://127.0.0.1:3000`) |
| `DATABASE_URL` | Neon Runtime | Pooled connection string |
| `DATABASE_URL_UNPOOLED` | Drizzle Kit | Direct connection string for migrations |
| `NEON_STORAGE_ENDPOINT` | Neon Storage | Branch S3 endpoint (`https://<branch>.storage...`) |
| `NEON_STORAGE_REGION` | Neon Storage | e.g., `ap-southeast-1` |
| `NEON_STORAGE_BUCKET` | Neon Storage | Private bucket name |
| `NEON_STORAGE_ACCESS_KEY_ID` | Neon Storage | Scoped `nak_live_...` key |
| `NEON_STORAGE_SECRET_ACCESS_KEY` | Neon Storage | Scoped `nsk_live_...` secret |
| `REDIS_URL` | Redis / BullMQ | `redis://...` or `rediss://...` |
