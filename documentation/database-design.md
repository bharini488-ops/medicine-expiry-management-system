# Database Design — MedVault Rx (MySQL 8.0)

## Overview
The database is normalized in **MySQL 8.0** (`utf8mb4`, `InnoDB`, `STRICT_TRANS_TABLES`) and managed exclusively through Django ORM migrations. It separates **master medicine catalog entries** (`medicines_medicine`) from **batch-level stock and expiry records** (`inventory_medicinebatch`), ensuring multiple batches of the same medicine maintain independent manufacturing dates, expiry dates, prices, and available quantities.

## Entity Relationship Diagram

```mermaid
erDiagram
    auth_user ||--|| accounts_ownerprofile : "owns"
    auth_user ||--o{ accounts_passwordresettoken : "requests"
    medicines_medicinecategory ||--o{ medicines_medicine : "categorizes"
    medicines_medicine ||--o{ inventory_medicinebatch : "stocked_as"
    medicines_medicine ||--o{ inventory_stocktransaction : "tracks"
    inventory_medicinebatch ||--o{ inventory_stocktransaction : "logs"
    medicines_medicine ||--o{ alerts_notification : "triggers"
    inventory_medicinebatch ||--o{ alerts_notification : "monitors"
```

## Tables & Constraints

### 1. `accounts_ownerprofile`
Stores single-owner / pharmacy metadata linked 1:1 with `auth_user` (`is_superuser=True`).
- `id` (BIGINT PK)
- `user_id` (BIGINT FK -> `auth_user.id`, UNIQUE, CASCADE)
- `full_name` (VARCHAR 150)
- `pharmacy_name` (VARCHAR 200)
- `phone` (VARCHAR 30)
- `address` (TEXT)
- `license_number` (VARCHAR 100)
- `gst_number` (VARCHAR 50)
- `created_at`, `updated_at` (DATETIME)

### 2. `accounts_passwordresettoken`
Stores hashed 6-digit OTP tokens (`otp_hash`) with expiration (`expires_at`) and attempt throttling (`attempts`, max 5).

### 3. `medicines_medicinecategory`
- `id` (BIGINT PK)
- `name` (VARCHAR 120, UNIQUE, INDEX)
- `description` (TEXT)
- `is_active` (BOOLEAN)
- `created_at`, `updated_at` (DATETIME)

### 4. `medicines_medicine`
- `id` (BIGINT PK)
- `name` (VARCHAR 200, INDEX)
- `generic_name` (VARCHAR 200, INDEX)
- `brand` (VARCHAR 150, INDEX)
- `category_id` (BIGINT FK -> `medicines_medicinecategory.id`, PROTECT)
- `description` (TEXT)
- `unit_type` (VARCHAR 40)
- `minimum_stock_level` (INT UNSIGNED)
- `barcode` (VARCHAR 100, UNIQUE, NULLABLE)
- `created_at`, `updated_at` (DATETIME)
- **Constraints & Indexes**:
  - `uniq_medicine_name_brand_unit` on `(name, brand, unit_type)`
  - `idx_med_name_generic` on `(name, generic_name)`
  - `idx_med_cat_name` on `(category_id, name)`

### 5. `inventory_medicinebatch`
- `id` (BIGINT PK)
- `medicine_id` (BIGINT FK -> `medicines_medicine.id`, CASCADE)
- `batch_number` (VARCHAR 100, INDEX)
- `manufacturing_date` (DATE)
- `expiry_date` (DATE, INDEX)
- `purchase_date` (DATE)
- `purchase_price` (DECIMAL 10,2)
- `selling_price` (DECIMAL 10,2)
- `initial_quantity` (INT UNSIGNED)
- `available_quantity` (INT UNSIGNED, INDEX)
- `supplier_name` (VARCHAR 150)
- `notes` (TEXT)
- `created_at`, `updated_at` (DATETIME)
- **Constraints & Indexes**:
  - `uniq_medicine_batch_number` on `(medicine_id, batch_number)`
  - `idx_batch_exp_qty` on `(expiry_date, available_quantity)`

### 6. `inventory_stocktransaction`
Immutable ledger of every stock addition, sale/dispense, adjustment, expired disposal, and supplier return.
- `id` (BIGINT PK)
- `medicine_id` (BIGINT FK -> `medicines_medicine.id`, CASCADE)
- `batch_id` (BIGINT FK -> `inventory_medicinebatch.id`, CASCADE)
- `transaction_type` (VARCHAR 30, INDEX)
- `quantity_change` (INT)
- `previous_quantity`, `new_quantity` (INT UNSIGNED)
- `reason` (VARCHAR 255)
- `reference_note` (TEXT)
- `created_at` (DATETIME, INDEX)

### 7. `alerts_systemsettings`
Singleton row (`pk=1`) storing configurable expiry thresholds (`upcoming_expiry_days=90`, `warning_expiry_days=30`, `critical_expiry_days=7`), `currency_symbol`, `auto_refresh_alerts_on_dashboard`, `low_stock_alert_enabled`, and optional SMTP settings.

### 8. `alerts_notification`
- `id` (BIGINT PK)
- `alert_type` (VARCHAR 30, INDEX)
- `severity` (VARCHAR 20, INDEX)
- `title` (VARCHAR 200)
- `message` (TEXT)
- `medicine_id` (BIGINT FK -> `medicines_medicine.id`, NULLABLE, CASCADE)
- `batch_id` (BIGINT FK -> `inventory_medicinebatch.id`, NULLABLE, CASCADE)
- `dedup_key` (VARCHAR 180, UNIQUE, INDEX) — guarantees zero duplicate notifications on repeated dashboard reloads.
- `is_read` (BOOLEAN, INDEX), `read_at` (DATETIME)
- `is_resolved` (BOOLEAN, INDEX), `emailed_at` (DATETIME)
- `created_at`, `updated_at` (DATETIME)
