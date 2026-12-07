"""Report dataset builders and PDF / Excel export generators."""
from datetime import date, timedelta
from io import BytesIO
from django.db.models import IntegerField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from alerts.models import SystemSettings
from inventory.models import MedicineBatch, StockTransaction, calculate_expiry_status
from medicines.models import Medicine


REPORT_DEFINITIONS = {
    "inventory": "Complete Medicine Inventory Report",
    "available_stock": "Current Available Saleable Stock Report",
    "upcoming_expiry": "Upcoming Expiry Batches Report",
    "critical_expiry": "Critical Expiry Batches Report",
    "expired": "Expired Medicine Batches Report",
    "low_stock": "Low Stock & Out-of-Stock Medicines Report",
    "stock_history": "Stock Movement & Adjustment History Report",
}


def _parse_date(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return date.fromisoformat(val.strip())
    except ValueError:
        return None


def build_report_dataset(
    *,
    report_type: str,
    start_date: str | None = None,
    end_date: str | None = None,
    category_id: str | None = None,
    search: str | None = None,
) -> dict:
    """Build normalized column/row report data directly from MySQL records."""
    if report_type not in REPORT_DEFINITIONS:
        raise ValueError(f"Unsupported report type: {report_type}")

    today = timezone.localdate()
    settings_obj = SystemSettings.get_solo()
    start_dt = _parse_date(start_date)
    end_dt = _parse_date(end_date)
    q = (search or "").strip()

    if report_type in ("inventory", "low_stock"):
        meds = Medicine.objects.select_related("category").annotate(
            saleable_stock=Coalesce(
                Sum(
                    "batches__available_quantity",
                    filter=Q(batches__expiry_date__gte=today, batches__available_quantity__gt=0),
                ),
                Value(0),
                output_field=IntegerField(),
            ),
            expired_stock=Coalesce(
                Sum(
                    "batches__available_quantity",
                    filter=Q(batches__expiry_date__lt=today, batches__available_quantity__gt=0),
                ),
                Value(0),
                output_field=IntegerField(),
            ),
        )
        if category_id:
            meds = meds.filter(category_id=category_id)
        if q:
            meds = meds.filter(
                Q(name__icontains=q)
                | Q(generic_name__icontains=q)
                | Q(brand__icontains=q)
                | Q(barcode__icontains=q)
            )
        if start_dt:
            meds = meds.filter(created_at__date__gte=start_dt)
        if end_dt:
            meds = meds.filter(created_at__date__lte=end_dt)

        rows = []
        for med in meds.order_by("name"):
            if report_type == "low_stock" and med.saleable_stock > med.minimum_stock_level:
                continue
            status_label = (
                "OUT_OF_STOCK"
                if med.saleable_stock == 0
                else ("LOW_STOCK" if med.saleable_stock <= med.minimum_stock_level else "NORMAL")
            )
            rows.append(
                {
                    "medicine_name": med.name,
                    "generic_name": med.generic_name,
                    "brand": med.brand,
                    "category": med.category.name,
                    "unit_type": med.unit_type,
                    "minimum_stock_level": med.minimum_stock_level,
                    "saleable_stock": med.saleable_stock,
                    "expired_stock": med.expired_stock,
                    "status": status_label,
                }
            )
        columns = [
            {"key": "medicine_name", "label": "Medicine Name"},
            {"key": "generic_name", "label": "Generic Name"},
            {"key": "brand", "label": "Brand"},
            {"key": "category", "label": "Category"},
            {"key": "unit_type", "label": "Unit"},
            {"key": "minimum_stock_level", "label": "Min Level"},
            {"key": "saleable_stock", "label": "Saleable Stock"},
            {"key": "expired_stock", "label": "Expired Held"},
            {"key": "status", "label": "Stock Status"},
        ]
        summary = {
            "total_records": len(rows),
            "total_saleable_units": sum(r["saleable_stock"] for r in rows),
            "total_expired_units": sum(r["expired_stock"] for r in rows),
        }

    elif report_type in ("available_stock", "upcoming_expiry", "critical_expiry", "expired"):
        batches = MedicineBatch.objects.select_related("medicine", "medicine__category").filter(
            available_quantity__gt=0
        )
        if category_id:
            batches = batches.filter(medicine__category_id=category_id)
        if q:
            batches = batches.filter(
                Q(medicine__name__icontains=q)
                | Q(medicine__generic_name__icontains=q)
                | Q(batch_number__icontains=q)
                | Q(supplier_name__icontains=q)
            )
        if start_dt:
            batches = batches.filter(expiry_date__gte=start_dt)
        if end_dt:
            batches = batches.filter(expiry_date__lte=end_dt)

        crit_end = today + timedelta(days=settings_obj.critical_expiry_days)
        up_end = today + timedelta(days=settings_obj.upcoming_expiry_days)

        if report_type == "available_stock":
            batches = batches.filter(expiry_date__gte=today)
        elif report_type == "upcoming_expiry":
            batches = batches.filter(expiry_date__gte=today, expiry_date__lte=up_end)
        elif report_type == "critical_expiry":
            batches = batches.filter(expiry_date__gte=today, expiry_date__lte=crit_end)
        elif report_type == "expired":
            batches = batches.filter(expiry_date__lt=today)

        rows = []
        for b in batches.order_by("expiry_date", "medicine__name"):
            rem = (b.expiry_date - today).days
            exp_status = calculate_expiry_status(rem, settings_obj)
            rows.append(
                {
                    "medicine_name": b.medicine.name,
                    "category": b.medicine.category.name,
                    "batch_number": b.batch_number,
                    "manufacturing_date": b.manufacturing_date.isoformat(),
                    "expiry_date": b.expiry_date.isoformat(),
                    "remaining_days": rem,
                    "expiry_status": exp_status,
                    "available_quantity": b.available_quantity,
                    "unit_type": b.medicine.unit_type,
                    "selling_price": float(b.selling_price),
                    "stock_value": round(float(b.selling_price) * b.available_quantity, 2),
                    "supplier_name": b.supplier_name or "-",
                }
            )
        columns = [
            {"key": "medicine_name", "label": "Medicine"},
            {"key": "category", "label": "Category"},
            {"key": "batch_number", "label": "Batch No."},
            {"key": "expiry_date", "label": "Expiry Date"},
            {"key": "remaining_days", "label": "Days Left"},
            {"key": "expiry_status", "label": "Expiry Status"},
            {"key": "available_quantity", "label": "Qty"},
            {"key": "unit_type", "label": "Unit"},
            {"key": "selling_price", "label": f"Unit Price ({settings_obj.currency_symbol})"},
            {"key": "stock_value", "label": f"Total Value ({settings_obj.currency_symbol})"},
            {"key": "supplier_name", "label": "Supplier"},
        ]
        summary = {
            "total_records": len(rows),
            "total_units": sum(r["available_quantity"] for r in rows),
            "total_stock_value": round(sum(r["stock_value"] for r in rows), 2),
            "currency_symbol": settings_obj.currency_symbol,
        }

    else:  # stock_history
        txs = StockTransaction.objects.select_related(
            "medicine", "medicine__category", "batch"
        ).all()
        if category_id:
            txs = txs.filter(medicine__category_id=category_id)
        if q:
            txs = txs.filter(
                Q(medicine__name__icontains=q)
                | Q(batch__batch_number__icontains=q)
                | Q(reason__icontains=q)
                | Q(reference_note__icontains=q)
            )
        if start_dt:
            txs = txs.filter(created_at__date__gte=start_dt)
        if end_dt:
            txs = txs.filter(created_at__date__lte=end_dt)

        rows = []
        for tx in txs.order_by("-created_at", "-id"):
            rows.append(
                {
                    "timestamp": timezone.localtime(tx.created_at).strftime("%Y-%m-%d %H:%M"),
                    "medicine_name": tx.medicine.name,
                    "category": tx.medicine.category.name,
                    "batch_number": tx.batch.batch_number,
                    "transaction_type": tx.get_transaction_type_display(),
                    "quantity_change": tx.quantity_change,
                    "previous_quantity": tx.previous_quantity,
                    "new_quantity": tx.new_quantity,
                    "reason": tx.reason,
                }
            )
        columns = [
            {"key": "timestamp", "label": "Date & Time"},
            {"key": "medicine_name", "label": "Medicine"},
            {"key": "category", "label": "Category"},
            {"key": "batch_number", "label": "Batch No."},
            {"key": "transaction_type", "label": "Transaction Type"},
            {"key": "quantity_change", "label": "Qty Change"},
            {"key": "previous_quantity", "label": "Prev Qty"},
            {"key": "new_quantity", "label": "New Qty"},
            {"key": "reason", "label": "Reason"},
        ]
        summary = {
            "total_records": len(rows),
            "total_added": sum(r["quantity_change"] for r in rows if r["quantity_change"] > 0),
            "total_removed": sum(abs(r["quantity_change"]) for r in rows if r["quantity_change"] < 0),
        }

    return {
        "report_type": report_type,
        "title": REPORT_DEFINITIONS[report_type],
        "generated_on": timezone.localtime(timezone.now()).strftime("%Y-%m-%d %H:%M"),
        "columns": columns,
        "rows": rows,
        "summary": summary,
    }


def render_excel_bytes(dataset: dict, pharmacy_name: str = "MedVault Care Pharmacy") -> bytes:
    """Export report dataset to a styled .xlsx workbook."""
    wb = Workbook()
    ws = wb.active
    ws.title = dataset["report_type"][:31]

    navy_fill = PatternFill(start_color="172554", end_color="172554", fill_type="solid")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    title_font = Font(color="172554", bold=True, size=14)
    meta_font = Font(color="475569", size=10)
    thin_border = Border(
        left=Side(style="thin", color="E2E8F0"),
        right=Side(style="thin", color="E2E8F0"),
        top=Side(style="thin", color="E2E8F0"),
        bottom=Side(style="thin", color="E2E8F0"),
    )

    columns = dataset["columns"]
    col_count = max(len(columns), 1)

    ws.cell(row=1, column=1, value=f"{pharmacy_name} — {dataset['title']}").font = title_font
    ws.cell(
        row=2,
        column=1,
        value=f"Generated: {dataset['generated_on']} | Total Records: {len(dataset['rows'])}",
    ).font = meta_font

    header_row = 4
    for idx, col in enumerate(columns, start=1):
        cell = ws.cell(row=header_row, column=idx, value=col["label"])
        cell.fill = navy_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
        cell.border = thin_border

    for r_idx, row in enumerate(dataset["rows"], start=header_row + 1):
        for c_idx, col in enumerate(columns, start=1):
            val = row.get(col["key"], "")
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.border = thin_border
            cell.alignment = Alignment(vertical="center")
            if r_idx % 2 == 1:
                cell.fill = zebra_fill

    for c_idx in range(1, col_count + 1):
        letter = get_column_letter(c_idx)
        max_len = 12
        for r_idx in range(header_row, len(dataset["rows"]) + header_row + 1):
            val = str(ws.cell(row=r_idx, column=c_idx).value or "")
            max_len = max(max_len, min(len(val) + 3, 42))
        ws.column_dimensions[letter].width = max_len

    ws.freeze_panes = f"A{header_row + 1}"

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def render_pdf_bytes(dataset: dict, pharmacy_name: str = "MedVault Care Pharmacy") -> bytes:
    """Export report dataset to a clean, printable landscape PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=24,
        rightMargin=24,
        topMargin=24,
        bottomMargin=24,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontSize=15,
        textColor=colors.HexColor("#172554"),
        spaceAfter=4,
    )
    meta_style = ParagraphStyle(
        "ReportMeta",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    )
    cell_style = ParagraphStyle(
        "TableCell",
        parent=styles["Normal"],
        fontSize=8,
        leading=10,
        textColor=colors.HexColor("#0F172A"),
    )
    header_cell_style = ParagraphStyle(
        "TableHeaderCell",
        parent=styles["Normal"],
        fontSize=8,
        leading=10,
        textColor=colors.white,
        fontName="Helvetica-Bold",
    )

    elements = [
        Paragraph(f"{pharmacy_name} — {dataset['title']}", title_style),
        Paragraph(
            f"Generated on {dataset['generated_on']} | Total Records: {len(dataset['rows'])}",
            meta_style,
        ),
    ]

    columns = dataset["columns"]
    table_data = [[Paragraph(col["label"], header_cell_style) for col in columns]]
    for row in dataset["rows"]:
        table_data.append(
            [Paragraph(str(row.get(col["key"], "")), cell_style) for col in columns]
        )

    if not dataset["rows"]:
        table_data.append([Paragraph("No records matched the selected filters.", cell_style)] + [""] * (len(columns) - 1))

    avail_width = landscape(A4)[0] - 48
    col_width = avail_width / max(len(columns), 1)
    table = Table(table_data, colWidths=[col_width] * len(columns), repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#172554")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 10))
    doc.build(elements)
    return buf.getvalue()
