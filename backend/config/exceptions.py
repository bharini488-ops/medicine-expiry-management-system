"""Safe and consistent DRF exception formatting."""
import logging
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


def custom_exception_handler(exc, context):
    """Return structured, safe JSON error payloads for all API exceptions."""
    if isinstance(exc, DjangoValidationError):
        detail = exc.message_dict if hasattr(exc, "message_dict") else {"detail": exc.messages}
        return Response(
            {"error": "Validation error", "details": detail},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, IntegrityError):
        logger.warning("Database integrity error: %s", exc)
        return Response(
            {
                "error": "Database constraint error",
                "detail": "A record with conflicting unique values already exists or violates data integrity.",
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(response.data, dict):
            if "detail" in response.data and "error" not in response.data:
                response.data["error"] = str(response.data["detail"])
        return response

    logger.exception("Unhandled API exception", exc_info=exc)
    return Response(
        {"error": "Internal server error", "detail": "An unexpected server error occurred."},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
