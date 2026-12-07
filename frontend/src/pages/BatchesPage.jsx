import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowUpDown,
  Boxes,
  Edit3,
  History,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { inventoryService } from "../services/inventoryService";
import { medicineService } from "../services/medicineService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import Pagination from "../components/Pagination";
import StatusBadge from "../components/StatusBadge";
import { EmptyState, LoadingState } from "../components/StateViews";

const TRANSACTION_OPTIONS = [
  { value: "SALE_OUT", label: "Sale / Dispense Out (-)" },
  { value: "STOCK_IN", label: "Restock / Purchase In (+)" },
  { value: "ADJUSTMENT_ADD", label: "Manual Adjustment (+)" },
  { value: "ADJUSTMENT_SUB", label: "Manual Adjustment (-)" },
  { value: "EXPIRED_DISPOSAL", label: "Expired Stock Disposal (-)" },
  { value: "RETURN", label: "Supplier Return (-)" },
];

export default function BatchesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const [batches, setBatches] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [allMedicines, setAllMedicines] = useState([]);
  const [stockSummary, setStockSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [medicineFilter, setMedicineFilter] = useState(searchParams.get("medicine") || "");
  const [expiryFilter, setExpiryFilter] = useState(searchParams.get("expiry_status") || "");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [ordering, setOrdering] = useState("expiry_date");

  // Add / Edit Batch modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);
  const [batchForm, setBatchForm] = useState({
    medicine: "",
    batch_number: "",
    manufacturing_date: "",
    expiry_date: "",
    purchase_date: new Date().toISOString().slice(0, 10),
    purchase_price: "",
    selling_price: "",
    initial_quantity: "",
    supplier_name: "",
    notes: "",
  });
  const [batchSaving, setBatchSaving] = useState(false);

  // Stock Adjustment modal
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({
    transaction_type: "SALE_OUT",
    quantity: "",
    reason: "",
    reference_note: "",
  });
  const [adjusting, setAdjusting] = useState(false);

  // History modal
  const [historyTarget, setHistoryTarget] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadReferenceData = useCallback(async () => {
    try {
      const [medList, sumData] = await Promise.all([
        medicineService.listMedicines({ all: "true" }),
        inventoryService.getStockSummary(),
      ]);
      setAllMedicines(medList);
      setStockSummary(sumData.summary);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load inventory summary."));
    }
  }, [toast]);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, ordering };
      if (search.trim()) params.search = search.trim();
      if (medicineFilter) params.medicine = medicineFilter;
      if (expiryFilter) params.expiry_status = expiryFilter;
      if (inStockOnly) params.in_stock_only = "true";

      const data = await inventoryService.listBatches(params);
      setBatches(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load medicine batches."));
    } finally {
      setLoading(false);
    }
  }, [page, ordering, search, medicineFilter, expiryFilter, inStockOnly, toast]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      openAddBatch(searchParams.get("medicine") || "");
      searchParams.delete("action");
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAddBatch = (preselectMedicineId = "") => {
    setEditingBatch(null);
    setBatchForm({
      medicine: preselectMedicineId || medicineFilter || (allMedicines[0]?.id ? String(allMedicines[0].id) : ""),
      batch_number: "",
      manufacturing_date: "",
      expiry_date: "",
      purchase_date: new Date().toISOString().slice(0, 10),
      purchase_price: "",
      selling_price: "",
      initial_quantity: "",
      supplier_name: "",
      notes: "",
    });
    setBatchModalOpen(true);
  };

  const openEditBatch = (batch) => {
    setEditingBatch(batch);
    setBatchForm({
      medicine: String(batch.medicine),
      batch_number: batch.batch_number,
      manufacturing_date: batch.manufacturing_date,
      expiry_date: batch.expiry_date,
      purchase_date: batch.purchase_date,
      purchase_price: String(batch.purchase_price),
      selling_price: String(batch.selling_price),
      initial_quantity: String(batch.initial_quantity),
      supplier_name: batch.supplier_name || "",
      notes: batch.notes || "",
    });
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (e) => {
    e.preventDefault();
    if (batchForm.expiry_date <= batchForm.manufacturing_date) {
      toast.error("Expiry date must be strictly after the manufacturing date.");
      return;
    }
    if (batchForm.purchase_date < batchForm.manufacturing_date) {
      toast.error("Purchase date cannot be earlier than manufacturing date.");
      return;
    }
    if (!editingBatch && Number(batchForm.initial_quantity) <= 0) {
      toast.error("Initial batch quantity must be greater than zero.");
      return;
    }

    setBatchSaving(true);
    try {
      const payload = {
        medicine: Number(batchForm.medicine),
        batch_number: batchForm.batch_number.trim().toUpperCase(),
        manufacturing_date: batchForm.manufacturing_date,
        expiry_date: batchForm.expiry_date,
        purchase_date: batchForm.purchase_date,
        purchase_price: Number(batchForm.purchase_price),
        selling_price: Number(batchForm.selling_price),
        supplier_name: batchForm.supplier_name.trim(),
        notes: batchForm.notes.trim(),
      };
      if (!editingBatch) {
        payload.initial_quantity = Number(batchForm.initial_quantity);
        await inventoryService.createBatch(payload);
        toast.success(`Added batch ${payload.batch_number} to inventory.`);
      } else {
        await inventoryService.updateBatch(editingBatch.id, payload);
        toast.success(`Updated batch ${payload.batch_number}.`);
      }
      setBatchModalOpen(false);
      await Promise.all([loadBatches(), loadReferenceData()]);
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save medicine batch."));
    } finally {
      setBatchSaving(false);
    }
  };

  const openAdjustModal = (batch) => {
    setAdjustTarget(batch);
    setAdjustForm({
      transaction_type: batch.is_expired ? "EXPIRED_DISPOSAL" : "SALE_OUT",
      quantity: batch.is_expired ? String(batch.available_quantity) : "",
      reason: batch.is_expired ? "Expired batch quarantine disposal" : "",
      reference_note: "",
    });
  };

  const handleAdjustStock = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const qty = Number(adjustForm.quantity);
    if (!qty || qty <= 0) {
      toast.error("Quantity must be greater than zero.");
      return;
    }
    if (!adjustForm.reason.trim()) {
      toast.error("Please enter a reason for this stock movement.");
      return;
    }

    setAdjusting(true);
    try {
      await inventoryService.adjustStock(adjustTarget.id, {
        transaction_type: adjustForm.transaction_type,
        quantity: qty,
        reason: adjustForm.reason.trim(),
        reference_note: adjustForm.reference_note.trim(),
      });
      toast.success(`Stock updated for batch ${adjustTarget.batch_number}.`);
      setAdjustTarget(null);
      await Promise.all([loadBatches(), loadReferenceData()]);
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Stock adjustment failed."));
    } finally {
      setAdjusting(false);
    }
  };

  const openBatchHistory = async (batch) => {
    setHistoryTarget(batch);
    setHistoryLoading(true);
    try {
      const rows = await inventoryService.getBatchHistory(batch.id);
      setHistoryRows(rows);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load batch history."));
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleDeleteBatch = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await inventoryService.deleteBatch(deleteTarget.id);
      toast.success(`Deleted batch ${deleteTarget.batch_number}.`);
      setDeleteTarget(null);
      await Promise.all([loadBatches(), loadReferenceData()]);
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to delete batch."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Stock Summary Strip */}
      {stockSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
            <p className="text-[11px] font-medium text-slate-500">Saleable Units</p>
            <p className="text-xl font-bold text-[#0D9488] mt-0.5">
              {stockSummary.total_saleable_units.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
            <p className="text-[11px] font-medium text-slate-500">Near-Expiry Units</p>
            <p className="text-xl font-bold text-amber-600 mt-0.5">
              {stockSummary.near_expiry_units.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
            <p className="text-[11px] font-medium text-slate-500">Expired Held Units</p>
            <p className="text-xl font-bold text-red-600 mt-0.5">
              {stockSummary.total_expired_units.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
            <p className="text-[11px] font-medium text-slate-500">Low Stock Items</p>
            <p className="text-xl font-bold text-amber-700 mt-0.5">{stockSummary.low_stock_count}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium text-slate-500">Out of Stock Items</p>
            <p className="text-xl font-bold text-rose-600 mt-0.5">{stockSummary.out_of_stock_count}</p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Every batch tracks its own expiry date and stock ledger. Expired batches are excluded from saleable stock.
        </p>
        <button
          type="button"
          onClick={() => openAddBatch("")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#172554] px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 shadow-card shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add New Batch
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search batch, medicine, supplier..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={medicineFilter}
            onChange={(e) => {
              setMedicineFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Medicines</option>
            {allMedicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.brand})
              </option>
            ))}
          </select>

          <select
            value={expiryFilter}
            onChange={(e) => {
              setExpiryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Expiry Statuses</option>
            <option value="EXPIRED">Expired</option>
            <option value="CRITICAL">Critical (0-7d)</option>
            <option value="WARNING">Warning (8-30d)</option>
            <option value="UPCOMING">Upcoming (31-90d)</option>
            <option value="NORMAL">Normal (&gt;90d)</option>
            <option value="AT_RISK">All At-Risk (Active)</option>
          </select>

          <select
            value={ordering}
            onChange={(e) => {
              setOrdering(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="expiry_date">Sort: Earliest Expiry (FEFO)</option>
            <option value="-expiry_date">Sort: Latest Expiry</option>
            <option value="available_quantity">Sort: Lowest Quantity</option>
            <option value="-available_quantity">Sort: Highest Quantity</option>
            <option value="-created_at">Sort: Recently Added</option>
          </select>

          <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => {
                setInStockOnly(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
            />
            In-stock batches only
          </label>
        </div>
      </div>

      {/* Batch Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Loading batches..." />
        ) : batches.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Boxes}
              title="No medicine batches found"
              description="Add a new batch with manufacturing and expiry dates to start tracking stock."
              action={
                <button
                  type="button"
                  onClick={() => openAddBatch("")}
                  className="rounded-xl bg-[#172554] px-4 py-2 text-xs font-semibold text-white"
                >
                  + Add New Batch
                </button>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5">Medicine / Batch</th>
                    <th className="px-5 py-3.5">Dates (Mfg / Exp)</th>
                    <th className="px-5 py-3.5">Remaining Days</th>
                    <th className="px-5 py-3.5">Stock Qty</th>
                    <th className="px-5 py-3.5">Pricing</th>
                    <th className="px-5 py-3.5">Expiry Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{b.medicine_name}</p>
                        <p className="text-xs text-slate-500">
                          Batch:{" "}
                          <span className="font-mono font-semibold text-slate-800">
                            {b.batch_number}
                          </span>
                          {b.supplier_name ? ` • ${b.supplier_name}` : ""}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        <span className="block">Mfg: {b.manufacturing_date}</span>
                        <span className="block font-semibold text-slate-900">Exp: {b.expiry_date}</span>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-semibold">
                        {b.remaining_days < 0 ? (
                          <span className="text-red-600">{Math.abs(b.remaining_days)}d overdue</span>
                        ) : b.remaining_days === 0 ? (
                          <span className="text-orange-600">Expires today</span>
                        ) : (
                          <span className="text-slate-800">{b.remaining_days} days</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-bold text-slate-900">
                          {b.available_quantity}
                        </span>{" "}
                        <span className="text-xs text-slate-500">/ {b.initial_quantity} {b.unit_type}</span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        <span className="block">Buy: {b.purchase_price}</span>
                        <span className="block font-semibold text-slate-800">Sell: {b.selling_price}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={b.expiry_status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAdjustModal(b)}
                            title="Adjust / Update Stock"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                          >
                            <ArrowUpDown className="h-3.5 w-3.5" />
                            Stock
                          </button>
                          <button
                            type="button"
                            onClick={() => openBatchHistory(b)}
                            title="Batch History"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditBatch(b)}
                            title="Edit Batch"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(b)}
                            title="Delete Batch"
                            className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalCount={totalCount} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Add / Edit Batch Modal */}
      <Modal
        isOpen={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={editingBatch ? `Edit Batch: ${editingBatch.batch_number}` : "Add New Medicine Batch"}
        subtitle="Each batch maintains an independent expiry date and stock balance."
      >
        <form onSubmit={handleSaveBatch} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine *</label>
              <select
                required
                disabled={Boolean(editingBatch)}
                value={batchForm.medicine}
                onChange={(e) => setBatchForm({ ...batchForm, medicine: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus:border-[#0D9488] focus:outline-none"
              >
                <option value="">Select a medicine...</option>
                {allMedicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.brand} — {m.unit_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number *</label>
              <input
                type="text"
                required
                value={batchForm.batch_number}
                onChange={(e) => setBatchForm({ ...batchForm, batch_number: e.target.value })}
                placeholder="e.g., B2026-A1"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Name (Optional)</label>
              <input
                type="text"
                value={batchForm.supplier_name}
                onChange={(e) => setBatchForm({ ...batchForm, supplier_name: e.target.value })}
                placeholder="e.g., MedCare Pharma Distributors"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Manufacturing Date *</label>
              <input
                type="date"
                required
                value={batchForm.manufacturing_date}
                onChange={(e) => setBatchForm({ ...batchForm, manufacturing_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date *</label>
              <input
                type="date"
                required
                value={batchForm.expiry_date}
                onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Date *</label>
              <input
                type="date"
                required
                value={batchForm.purchase_date}
                onChange={(e) => setBatchForm({ ...batchForm, purchase_date: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            {!editingBatch && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Quantity *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={batchForm.initial_quantity}
                  onChange={(e) => setBatchForm({ ...batchForm, initial_quantity: e.target.value })}
                  placeholder="e.g., 100"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Price *</label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={batchForm.purchase_price}
                onChange={(e) => setBatchForm({ ...batchForm, purchase_price: e.target.value })}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Price *</label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={batchForm.selling_price}
                onChange={(e) => setBatchForm({ ...batchForm, selling_price: e.target.value })}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                value={batchForm.notes}
                onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
                placeholder="Shelf rack location or invoice reference..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={batchSaving}
              className="rounded-xl bg-[#172554] px-5 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
            >
              {batchSaving ? "Saving..." : editingBatch ? "Update Batch" : "Create Batch"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        isOpen={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Adjust Stock: ${adjustTarget?.batch_number || ""}`}
        subtitle={`${adjustTarget?.medicine_name || ""} • Available: ${adjustTarget?.available_quantity ?? 0} ${adjustTarget?.unit_type || ""}`}
        size="md"
      >
        {adjustTarget && (
          <form onSubmit={handleAdjustStock} className="space-y-4">
            {adjustTarget.is_expired && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <strong>Expired Batch Safeguard:</strong> This batch expired on {adjustTarget.expiry_date}. Selling or dispensing is blocked; record an Expired Stock Disposal or Supplier Return instead.
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Movement Type *
              </label>
              <select
                value={adjustForm.transaction_type}
                onChange={(e) => setAdjustForm({ ...adjustForm, transaction_type: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              >
                {TRANSACTION_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={adjustTarget.is_expired && opt.value === "SALE_OUT"}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min={1}
                required
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                placeholder="Enter units"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason *</label>
              <input
                type="text"
                required
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                placeholder="e.g., Retail counter dispense / Stock count correction"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference Note (Optional)
              </label>
              <input
                type="text"
                value={adjustForm.reference_note}
                onChange={(e) => setAdjustForm({ ...adjustForm, reference_note: e.target.value })}
                placeholder="Invoice number or audit reference"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjusting}
                className="rounded-xl bg-[#0D9488] px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {adjusting ? "Recording..." : "Record Stock Movement"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Batch History Modal */}
      <Modal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={`Batch Ledger: ${historyTarget?.batch_number || ""}`}
        subtitle={historyTarget?.medicine_name || ""}
      >
        {historyLoading ? (
          <LoadingState message="Loading batch transaction history..." />
        ) : historyRows.length === 0 ? (
          <EmptyState
            icon={History}
            title="No transactions recorded"
            description="Transactions will appear here whenever stock is added or adjusted."
          />
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {historyRows.map((tx) => (
              <div key={tx.id} className="flex items-start justify-between gap-4 px-4 py-3 bg-white">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{tx.transaction_type_display}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{tx.reason}</p>
                  {tx.reference_note && (
                    <p className="text-[11px] text-slate-400 mt-0.5">{tx.reference_note}</p>
                  )}
                  <p className="text-[11px] text-slate-400 mt-1">
                    {new Date(tx.created_at).toLocaleString()}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`inline-block text-sm font-bold ${
                      tx.quantity_change >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {tx.quantity_change >= 0 ? `+${tx.quantity_change}` : tx.quantity_change}
                  </span>
                  <p className="text-[11px] text-slate-500">
                    {tx.previous_quantity} &rarr; {tx.new_quantity}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteBatch}
        title="Delete Batch"
        message={`Are you sure you want to delete batch "${deleteTarget?.batch_number}" (${deleteTarget?.medicine_name})? Its stock transaction history will also be removed.`}
        confirmLabel="Delete Batch"
        loading={deleting}
      />
    </div>
  );
}
