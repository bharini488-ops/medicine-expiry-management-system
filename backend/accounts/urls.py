from django.urls import path
from .views import (
    AdminAccountDetailView,
    AdminAccountListCreateView,
    ChangePasswordView,
    ForgotPasswordView,
    OwnerLoginView,
    OwnerLogoutView,
    OwnerProfileView,
    OwnerTokenRefreshView,
    ResetPasswordView,
)

urlpatterns = [
    path("login/", OwnerLoginView.as_view(), name="owner-login"),
    path("refresh/", OwnerTokenRefreshView.as_view(), name="token-refresh"),
    path("logout/", OwnerLogoutView.as_view(), name="owner-logout"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="reset-password"),
    path("profile/", OwnerProfileView.as_view(), name="owner-profile"),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
    path("admins/", AdminAccountListCreateView.as_view(), name="admin-accounts-list"),
    path("admins/<int:pk>/", AdminAccountDetailView.as_view(), name="admin-accounts-detail"),
]
