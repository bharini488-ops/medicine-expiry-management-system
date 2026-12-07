import api from "./api";

export const inventoryService = {
  listBatches: (params) => api.get("/inventory/batches/", { params }).then((r) => r.data),
  getBatch: (id) => api.get(`/inventory/batches/${id}/`).then((r) => r.data),
  createBatch: (payload) => api.post("/inventory/batches/", payload).then((r) => r.data),
  updateBatch: (id, payload) => api.patch(`/inventory/batches/${id}/`, payload).then((r) => r.data),
  deleteBatch: (id) => api.delete(`/inventory/batches/${id}/`).then((r) => r.data),
  adjustStock: (id, payload) =>
    api.post(`/inventory/batches/${id}/adjust-stock/`, payload).then((r) => r.data),
  getBatchHistory: (id) => api.get(`/inventory/batches/${id}/history/`).then((r) => r.data),
  listTransactions: (params) => api.get("/inventory/transactions/", { params }).then((r) => r.data),
  getStockSummary: () => api.get("/inventory/stock-summary/").then((r) => r.data),
};
