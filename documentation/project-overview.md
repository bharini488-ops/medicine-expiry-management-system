# Project Overview — Medicine Expiry Alert & Pharmacy Inventory Management System

## 1. Purpose
**MedVault Rx (Medicine Expiry Alert & Pharmacy Inventory Management System)** is a single-owner SaaS web application built specifically for an independent medical shop owner. It eliminates manual expiry tracking spreadsheets by continuously evaluating every medicine batch against the current date, isolating expired stock from saleable inventory, and generating non-duplicating expiry and low-stock alerts.

## 2. Technology Stack
- **Frontend**: React.js 18, JavaScript (ES2023), HTML5, CSS3, Tailwind CSS 3, Recharts, React Router v6, Axios, Lucide React icons
- **Backend**: Python 3.14, Django 6.0, Django REST Framework 3.17, SimpleJWT (with token blacklisting), ReportLab (PDF), OpenPyXL (Excel)
- **Database**: MySQL 8.0 (`mysqlclient`, InnoDB, `utf8mb4`)

## 3. Core Architecture Highlights
1. **Single-Owner Security**: Only one `ADMIN / OWNER` role (`is_superuser=True`) exists. Created securely via `python manage.py create_owner` with zero hardcoded production passwords.
2. **Batch-Level FEFO Inventory**: Each `Medicine` can have unlimited `MedicineBatch` records with separate manufacturing dates, expiry dates, pricing, suppliers, and quantities.
3. **Automatic Expiry Alert Engine**:
   - `remaining_days = expiry_date - current_date`
   - Default thresholds (configurable in Settings): `>90d` Normal, `31–90d` Upcoming, `8–30d` Warning, `0–7d` Critical, `<0d` Expired.
   - Deduplicated via unique `dedup_key` so repeated dashboard reloads never spam duplicate alerts.
   - Expired batches remain in MySQL for audit/reporting and are excluded from available saleable stock (and blocked from `SALE_OUT` dispensing).
4. **Scheduled Alert Command**: `python manage.py check_expiry_alerts [--send-emails]` can be scheduled via Windows Task Scheduler or cron for daily automated scans.
5. **Audit & Reporting**: Every batch creation and adjustment writes an immutable `StockTransaction` row. Seven dedicated reports support filtering and instant **PDF**, **Excel (.xlsx)**, and **Print** output.

## 4. Setup & Running Guide

### Backend Setup
1. Configure `backend/.env` from `backend/.env.example` with your MySQL credentials and `DJANGO_SECRET_KEY`.
2. Ensure MySQL 8.0 is running and database `pharmacy_inventory_db` exists (`CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`).
3. Install dependencies and migrate:
   ```bash
   cd backend
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py create_owner
   ```
4. Run the API server:
   ```bash
   python manage.py runserver 127.0.0.1:8000
   ```

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173` in your browser.
