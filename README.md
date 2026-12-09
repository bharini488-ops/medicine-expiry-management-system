# Medicine Expiry Alert & Pharmacy Inventory Management System (MedVault Rx)

A full-stack, single-owner pharmacy inventory and automated batch-expiry tracking web application built with **React + Tailwind CSS + Recharts**, **Django + Django REST Framework**, and **MySQL 8.0**.

## Key Features
- **Single-Owner / Admin Portal**: Secure JWT authentication with Remember Me, Show/Hide password, Forgot/Reset Password OTP flow, and token-blacklisted logout.
- **Live Analytics Dashboard**: Summary KPI cards, 4 interactive Recharts visualizations (Monthly Stock Overview, Expiry Distribution, Category-Wise Stock, Upcoming Expiry Summary), and actionable alert tables from live MySQL data.
- **Medicine Catalog & Categories**: Full CRUD, search, category/stock filters, sorting, and pagination.
- **Multi-Batch & FEFO Stock Control**: Independent batch numbers, manufacturing/expiry/purchase dates, pricing, supplier tracking, stock adjustments, immutable `StockTransaction` audit ledger, and strict expired-batch sale prevention.
- **Automatic Expiry Alert Engine**: Evaluates `remaining_days = expiry_date - current_date` across configurable thresholds (default 90 / 30 / 7 days), excludes expired stock from saleable inventory, and deduplicates notifications cleanly.
- **Reports & Exports**: 7 filterable reports with **PDF**, **Excel (.xlsx)**, and **Print** export.

## Quick Start (Windows)
### First-Time Setup on a New System
Run one command from the project root after cloning:
- **Interactive (enter your own ID/password or press Enter for defaults)**: `.\setup.bat`
- **Zero-prompt auto setup**: `.\setup.bat --auto`

`setup.bat` installs backend & frontend dependencies, auto-generates `backend/.env` (using SQLite out-of-the-box if MySQL 8.0 is not configured), runs migrations, creates the owner login, and seeds sample medicines/batches/alerts.

### Running the App
Run everything cleanly with the included launcher scripts or from separate VS Code terminals:
- **One-click / One-command**: `.\start-all.bat`
- **Backend only**: `.\start-backend.bat` (auto-starts portable MySQL if configured and present at `D:\mysql-8.0`, then runs `python manage.py runserver 127.0.0.1:8000`)
- **Frontend only**: `.\start-frontend.bat` (runs `npm run dev` on `http://127.0.0.1:5173`)

## Documentation
- [Project Overview & Setup](documentation/project-overview.md)
- [Database Design](documentation/database-design.md)
- [API Documentation](documentation/api-documentation.md)
