import api from "./api";

export const authService = {
  login: (payload) => api.post("/auth/login/", payload).then((r) => r.data),
  logout: (refresh) => api.post("/auth/logout/", { refresh }).then((r) => r.data),
  forgotPassword: (identifier) =>
    api.post("/auth/forgot-password/", { identifier }).then((r) => r.data),
  resetPassword: (payload) => api.post("/auth/reset-password/", payload).then((r) => r.data),
  getProfile: () => api.get("/auth/profile/").then((r) => r.data),
  updateProfile: (payload) => api.put("/auth/profile/", payload).then((r) => r.data),
  changePassword: (payload) => api.post("/auth/change-password/", payload).then((r) => r.data),

  listAdmins: () => api.get("/auth/admins/").then((r) => r.data),
  createAdmin: (payload) => api.post("/auth/admins/", payload).then((r) => r.data),
  updateAdminStatus: (id, is_active) =>
    api.patch(`/auth/admins/${id}/`, { is_active }).then((r) => r.data),
  deleteAdmin: (id) => api.delete(`/auth/admins/${id}/`).then((r) => r.data),
};
