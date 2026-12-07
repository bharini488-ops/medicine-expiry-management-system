import api from "./api";

export const alertService = {
  getDashboard: () => api.get("/alerts/dashboard/").then((r) => r.data),
  getExpiryMonitor: (params) => api.get("/alerts/expiry-monitor/", { params }).then((r) => r.data),
  listNotifications: (params) => api.get("/alerts/notifications/", { params }).then((r) => r.data),
  getUnreadCount: () => api.get("/alerts/notifications/unread-count/").then((r) => r.data),
  markRead: (id, isRead = true) =>
    api.post(`/alerts/notifications/${id}/mark-read/`, { is_read: isRead }).then((r) => r.data),
  markAllRead: () => api.post("/alerts/notifications/mark-all-read/").then((r) => r.data),
  refreshAlerts: (sendEmails = false) =>
    api.post("/alerts/refresh/", { send_emails: sendEmails }).then((r) => r.data),
  getSettings: () => api.get("/alerts/settings/").then((r) => r.data),
  updateSettings: (payload) => api.put("/alerts/settings/", payload).then((r) => r.data),
};

export const reportService = {
  getReport: (params) => api.get("/reports/", { params }).then((r) => r.data),
  exportReportBlob: (params) =>
    api.get("/reports/", { params, responseType: "blob" }).then((r) => r.data),
};
