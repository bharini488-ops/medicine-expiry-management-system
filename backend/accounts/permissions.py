"""Owner-only authorization permissions."""
from rest_framework.permissions import BasePermission


class IsPharmacyOwner(BasePermission):
    """Restrict access strictly to the authenticated active pharmacy owner/admin."""

    message = "Only the authorized pharmacy owner may access this resource."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.is_superuser
        )
