import api from "./api";

export const medicineService = {
  listMedicines: (params) => api.get("/medicines/", { params }).then((r) => r.data),
  getMedicine: (id) => api.get(`/medicines/${id}/`).then((r) => r.data),
  createMedicine: (payload) => api.post("/medicines/", payload).then((r) => r.data),
  updateMedicine: (id, payload) => api.put(`/medicines/${id}/`, payload).then((r) => r.data),
  deleteMedicine: (id) => api.delete(`/medicines/${id}/`).then((r) => r.data),

  listCategories: (params) => api.get("/medicines/categories/", { params }).then((r) => r.data),
  createCategory: (payload) => api.post("/medicines/categories/", payload).then((r) => r.data),
  updateCategory: (id, payload) =>
    api.put(`/medicines/categories/${id}/`, payload).then((r) => r.data),
  deleteCategory: (id) => api.delete(`/medicines/categories/${id}/`).then((r) => r.data),
};
