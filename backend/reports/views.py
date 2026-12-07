"""API views for pharmacy inventory, expiry, and stock reports + PDF/Excel export."""
from django.http import HttpResponse
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import OwnerProfile
from accounts.permissions import IsPharmacyOwner
from .services import (
    REPORT_DEFINITIONS,
    build_report_dataset,
    render_excel_bytes,
    render_pdf_bytes,
)


class ReportGenerateView(APIView):
    """Return structured report JSON or stream PDF / Excel export."""

    permission_classes = [IsPharmacyOwner]

    def get(self, request):
        report_type = (request.query_params.get("type") or "inventory").strip()
        if report_type not in REPORT_DEFINITIONS:
            return Response(
                {
                    "error": "Invalid report type",
                    "available_types": list(REPORT_DEFINITIONS.keys()),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        dataset = build_report_dataset(
            report_type=report_type,
            start_date=request.query_params.get("start_date"),
            end_date=request.query_params.get("end_date"),
            category_id=request.query_params.get("category"),
            search=request.query_params.get("search"),
        )

        export_format = (request.query_params.get("export") or "json").strip().lower()
        profile = OwnerProfile.objects.filter(user=request.user).first()
        pharmacy_name = profile.pharmacy_name if profile else "MedVault Care Pharmacy"

        if export_format == "xlsx":
            content = render_excel_bytes(dataset, pharmacy_name=pharmacy_name)
            resp = HttpResponse(
                content,
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            resp["Content-Disposition"] = f'attachment; filename="{report_type}_report.xlsx"'
            return resp

        if export_format == "pdf":
            content = render_pdf_bytes(dataset, pharmacy_name=pharmacy_name)
            resp = HttpResponse(content, content_type="application/pdf")
            resp["Content-Disposition"] = f'attachment; filename="{report_type}_report.pdf"'
            return resp

        return Response(dataset, status=status.HTTP_200_OK)
