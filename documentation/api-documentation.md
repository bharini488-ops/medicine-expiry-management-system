# API Documentation — MedVault Rx

Base URL: `http://127.0.0.1:8000/api`

All protected endpoints require JWT Bearer authentication (`Authorization: Bearer <access_token>`) and enforce the single-owner `IsPharmacyOwner` permission (`is_active=True` and `is_superuser=True`).

## 1. Health & Authentication (`/api/auth/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health/` | Public | Service health check |
| `POST` | `/api/auth/login/` | Public | Owner login via `identifier` (email or username), `password`, `remember_me` |
| `POST` | `/api/auth/refresh/` | Public | Refresh access token using `refresh` |
| `POST` | `/api/auth/logout/` | Owner | Blacklists refresh token for secure logout |
| `POST` | `/api/auth/forgot-password/` | Public | Sends 6-digit OTP verification code to owner email/console |
| `POST` | `/api/auth/reset-password/` | Public | Validates OTP and sets new password |
| `GET/PUT/PATCH` | `/api/auth/profile/` | Owner | View or update owner & pharmacy profile |
| `POST` | `/api/auth/change-password/` | Owner | Change password while authenticated |
| `GET/POST` | `/api/auth/admins/` | Owner | List all Admin accounts or add another Admin (`ADMIN / OWNER`) |
| `PATCH/DELETE` | `/api/auth/admins/<id>/` | Owner | Enable/disable or remove another Admin (self-protected) |

## 2. Medicines & Categories (`/api/medicines/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET/POST` | `/api/medicines/categories/` | Owner | List or create medicine categories |
| `GET/PUT/DELETE` | `/api/medicines/categories/<id>/` | Owner | Manage category (deletion blocked if medicines reference it) |
| `GET/POST` | `/api/medicines/` | Owner | List (paginated, search, `category`, `stock_status`, `ordering`, `all=true`) or create medicine |
| `GET/PUT/PATCH/DELETE` | `/api/medicines/<id>/` | Owner | Retrieve, update, or delete medicine with live `saleable_stock` and `expired_stock` |

## 3. Batches & Stock Control (`/api/inventory/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET/POST` | `/api/inventory/batches/` | Owner | List/filter batches (`medicine`, `expiry_status`, `in_stock_only`, `search`, `ordering`) or create batch with initial `STOCK_IN` |
| `GET/PUT/PATCH/DELETE` | `/api/inventory/batches/<id>/` | Owner | Retrieve, update metadata, or delete batch |
| `POST` | `/api/inventory/batches/<id>/adjust-stock/` | Owner | Transactional stock adjustment (`STOCK_IN`, `SALE_OUT`, `ADJUSTMENT_ADD`, `ADJUSTMENT_SUB`, `EXPIRED_DISPOSAL`, `RETURN`). Blocks `SALE_OUT` on expired batches and prevents negative quantities |
| `GET` | `/api/inventory/batches/<id>/history/` | Owner | Immutable transaction log for a single batch |
| `GET` | `/api/inventory/transactions/` | Owner | Paginated global stock movement ledger (`transaction_type`, `start_date`, `end_date`, `search`) |
| `GET` | `/api/inventory/stock-summary/` | Owner | Live saleable units, near-expiry units, expired held units, low-stock and out-of-stock lists |

## 4. Expiry Alerts, Dashboard & Settings (`/api/alerts/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/alerts/dashboard/` | Owner | Live MySQL summary cards, Recharts analytics datasets, and active expiry/zero-stock alert lists |
| `GET` | `/api/alerts/expiry-monitor/` | Owner | Filterable batch expiry monitor (`AT_RISK`, `EXPIRED`, `CRITICAL`, `WARNING`, `UPCOMING`, `NORMAL`) |
| `GET` | `/api/alerts/notifications/` | Owner | Paginated alert notifications with `is_read`, `alert_type`, `severity`, `search`, and `unread_count` |
| `GET` | `/api/alerts/notifications/unread-count/` | Owner | Fast unread and active critical alert counts |
| `POST` | `/api/alerts/notifications/<id>/mark-read/` | Owner | Toggle or mark single notification read |
| `POST` | `/api/alerts/notifications/mark-all-read/` | Owner | Mark all unread notifications read |
| `POST` | `/api/alerts/refresh/` | Owner | Trigger immediate batch expiry and stock sync |
| `GET/PUT/PATCH` | `/api/alerts/settings/` | Owner | Read or update `SystemSettings` thresholds and optional SMTP configuration |

## 5. Reports & Exports (`/api/reports/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/reports/` | Owner | Query params: `type` (`inventory`, `available_stock`, `upcoming_expiry`, `critical_expiry`, `expired`, `low_stock`, `stock_history`), `category`, `start_date`, `end_date`, `search`, `export` (`json`, `pdf`, `xlsx`) |
