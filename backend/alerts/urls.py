from django.urls import path
from .views import (
    DashboardOverviewView,
    ExpiryMonitorView,
    NotificationListView,
    NotificationMarkAllReadView,
    NotificationMarkReadView,
    NotificationUnreadCountView,
    RefreshAlertsView,
    SystemSettingsView,
)

urlpatterns = [
    path("dashboard/", DashboardOverviewView.as_view(), name="dashboard-overview"),
    path("expiry-monitor/", ExpiryMonitorView.as_view(), name="expiry-monitor"),
    path("notifications/", NotificationListView.as_view(), name="notifications-list"),
    path("notifications/unread-count/", NotificationUnreadCountView.as_view(), name="notifications-unread"),
    path("notifications/mark-all-read/", NotificationMarkAllReadView.as_view(), name="notifications-mark-all"),
    path("notifications/<int:pk>/mark-read/", NotificationMarkReadView.as_view(), name="notifications-mark-read"),
    path("refresh/", RefreshAlertsView.as_view(), name="alerts-refresh"),
    path("settings/", SystemSettingsView.as_view(), name="system-settings"),
]
