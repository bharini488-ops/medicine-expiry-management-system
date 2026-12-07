import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Boxes,
  Edit3,
  Eye,
  FolderPlus,
  Pill,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { medicineService } from "../services/medicineService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import Pagination from "../components/Pagination";
import StatusBadge from "../components/StatusBadge";
import { EmptyState, LoadingState } from "../components/StateViews";

const UNIT_TYPES = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Bottle",
  "Injection",
  "Ointment",
  "Drops",
  "Inhaler",
  "Strip",
  "Box",
  "Sachet",
  "Vial",
  "Tube",
  "Powder",
  "Other",
];

const INITIAL_MED_FORM = {
  name: "",
  generic_name: "",
  brand: "",
  category: "",
  description: "",
  unit_type: "Tablet",
  minimum_stock_level: 10,
  barcode: "",
};

export default function MedicinesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [medicines, setMedicines] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stockFilter, setStockFilter] = useState(searchParams.get("stock_status") || "");
  const [ordering, setOrdering] = useState("name");

  // Medicine modal state
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState(null);
  const [medForm, setMedForm] = useState(INITIAL_MED_FORM);
  const [medSaving, setMedSaving] = useState(false);

  // View medicine detail modal
  const [viewMed, setViewMed] = useState(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [editingCat, setEditingCat] = useState(null);
  const [catSaving, setCatSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      const data = await medicineService.listCategories();
      setCategories(data);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load categories."));
    }
  }, [toast]);

  const loadMedicines = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, ordering };
      if (search.trim()) params.search = search.trim();
      if (categoryFilter) params.category = categoryFilter;
      if (stockFilter) params.stock_status = stockFilter;

      const data = await medicineService.listMedicines(params);
      setMedicines(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load medicines."));
    } finally {
      setLoading(false);
    }
  }, [page, ordering, search, categoryFilter, stockFilter, toast]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadMedicines();
  }, [loadMedicines]);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      openAddMedicine();
      searchParams.delete("action");
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAddMedicine = () => {
    setEditingMed(null);
    setMedForm({
      ...INITIAL_MED_FORM,
      category: categories[0]?.id ? String(categories[0].id) : "",
    });
    setMedModalOpen(true);
  };

  const openEditMedicine = (med) => {
    setEditingMed(med);
    setMedForm({
      name: med.name,
      generic_name: med.generic_name,
      brand: med.brand,
      category: String(med.category),
      description: med.description || "",
      unit_type: med.unit_type,
      minimum_stock_level: med.minimum_stock_level,
      barcode: med.barcode || "",
    });
    setMedModalOpen(true);
  };

  const handleSaveMedicine = async (e) => {
    e.preventDefault();
    if (!medForm.name.trim() || !medForm.generic_name.trim() || !medForm.brand.trim()) {
      toast.error("Medicine name, generic name, and brand are required.");
      return;
    }
    if (!medForm.category) {
      toast.error("Please select or create a medicine category first.");
      return;
    }
    if (Number(medForm.minimum_stock_level) < 0) {
      toast.error("Minimum stock level cannot be negative.");
      return;
    }

    setMedSaving(true);
    const payload = {
      ...medForm,
      name: medForm.name.trim(),
      generic_name: medForm.generic_name.trim(),
      brand: medForm.brand.trim(),
      category: Number(medForm.category),
      minimum_stock_level: Number(medForm.minimum_stock_level),
      barcode: medForm.barcode.trim() || null,
    };

    try {
      if (editingMed) {
        await medicineService.updateMedicine(editingMed.id, payload);
        toast.success(`Updated "${payload.name}".`);
      } else {
        await medicineService.createMedicine(payload);
        toast.success(`Added "${payload.name}" to catalog.`);
      }
      setMedModalOpen(false);
      await loadMedicines();
      await loadCategories();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not save medicine."));
    } finally {
      setMedSaving(false);
    }
  };

  const handleDeleteMedicine = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await medicineService.deleteMedicine(deleteTarget.id);
      toast.success(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadMedicines();
      await loadCategories();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Unable to delete medicine."));
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!catName.trim()) {
      toast.error("Category name is required.");
      return;
    }
    setCatSaving(true);
    try {
      if (editingCat) {
        await medicineService.updateCategory(editingCat.id, {
          name: catName.trim(),
          description: catDesc.trim(),
          is_active: true,
        });
        toast.success(`Category "${catName.trim()}" updated.`);
      } else {
        const created = await medicineService.createCategory({
          name: catName.trim(),
          description: catDesc.trim(),
          is_active: true,
        });
        toast.success(`Category "${created.name}" created.`);
        if (medModalOpen && !medForm.category) {
          setMedForm((f) => ({ ...f, category: String(created.id) }));
        }
      }
      setCatName("");
      setCatDesc("");
      setEditingCat(null);
      await loadCategories();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to save category."));
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (cat) => {
    try {
      await medicineService.deleteCategory(cat.id);
      toast.success(`Deleted category "${cat.name}".`);
      await loadCategories();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Cannot delete category."));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Maintain your master medicine catalog. Individual expiry dates are managed per batch.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-card"
          >
            <Tag className="h-3.5 w-3.5 text-[#0D9488]" />
            Manage Categories ({categories.length})
          </button>
          <button
            type="button"
            onClick={openAddMedicine}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#172554] px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 shadow-card"
          >
            <Plus className="h-4 w-4" />
            Add Medicine
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, generic, brand, barcode..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.medicine_count})
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Stock Statuses</option>
            <option value="NORMAL">Normal Stock</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
          </select>

          <select
            value={ordering}
            onChange={(e) => {
              setOrdering(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="name">Sort: Name (A → Z)</option>
            <option value="-name">Sort: Name (Z → A)</option>
            <option value="saleable_stock">Sort: Lowest Stock</option>
            <option value="-saleable_stock">Sort: Highest Stock</option>
            <option value="-created_at">Sort: Recently Added</option>
          </select>
        </div>
      </div>

      {/* Medicines Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Loading medicine catalog..." />
        ) : medicines.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Pill}
              title="No medicines found"
              description="Add your first medicine or clear active filters to view your catalog."
              action={
                <button
                  type="button"
                  onClick={openAddMedicine}
                  className="rounded-xl bg-[#172554] px-4 py-2 text-xs font-semibold text-white"
                >
                  + Add Medicine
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
                    <th className="px-5 py-3.5">Medicine Details</th>
                    <th className="px-5 py-3.5">Category</th>
                    <th className="px-5 py-3.5">Unit / Min</th>
                    <th className="px-5 py-3.5">Saleable Stock</th>
                    <th className="px-5 py-3.5">Batches / Earliest Expiry</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {medicines.map((med) => (
                    <tr key={med.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{med.name}</p>
                        <p className="text-xs text-slate-500">
                          {med.generic_name} &bull; {med.brand}
                          {med.barcode ? ` • #${med.barcode}` : ""}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">{med.category_name}</td>
                      <td className="px-5 py-3.5 text-slate-600">
                        <span className="font-medium text-slate-800">{med.unit_type}</span>
                        <span className="block text-xs text-slate-500">Min: {med.minimum_stock_level}</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-sm font-bold text-slate-900">
                          {med.saleable_stock} {med.unit_type}
                        </span>
                        {med.expired_stock > 0 && (
                          <span className="block text-[11px] font-medium text-red-600">
                            +{med.expired_stock} expired held
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {med.active_batches} active
                        </span>{" "}
                        / {med.total_batches} total
                        <span className="block text-slate-500">
                          {med.earliest_expiry_date
                            ? `Next exp: ${med.earliest_expiry_date}`
                            : "No active batch"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={med.stock_status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/batches?medicine=${med.id}`)}
                            title="Manage batches"
                            className="rounded-lg border border-slate-200 p-1.5 text-teal-700 hover:bg-teal-50"
                          >
                            <Boxes className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewMed(med)}
                            title="View medicine details"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditMedicine(med)}
                            title="Edit medicine"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(med)}
                            title="Delete medicine"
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

      {/* Add / Edit Medicine Modal */}
      <Modal
        isOpen={medModalOpen}
        onClose={() => setMedModalOpen(false)}
        title={editingMed ? `Edit Medicine: ${editingMed.name}` : "Add New Medicine"}
        subtitle="Enter master product specifications. Batch expiry dates are added separately."
      >
        <form onSubmit={handleSaveMedicine} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Medicine Name *
              </label>
              <input
                type="text"
                required
                value={medForm.name}
                onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                placeholder="e.g., Amoxicillin 500mg"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Generic Name *
              </label>
              <input
                type="text"
                required
                value={medForm.generic_name}
                onChange={(e) => setMedForm({ ...medForm, generic_name: e.target.value })}
                placeholder="e.g., Amoxicillin Trihydrate"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Brand / Manufacturer *
              </label>
              <input
                type="text"
                required
                value={medForm.brand}
                onChange={(e) => setMedForm({ ...medForm, brand: e.target.value })}
                placeholder="e.g., Cipla / GSK"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Medicine Category *
                </label>
                <button
                  type="button"
                  onClick={() => setCatModalOpen(true)}
                  className="text-[11px] font-semibold text-[#0D9488] hover:underline"
                >
                  + New Category
                </button>
              </div>
              <select
                required
                value={medForm.category}
                onChange={(e) => setMedForm({ ...medForm, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Type *</label>
              <select
                value={medForm.unit_type}
                onChange={(e) => setMedForm({ ...medForm, unit_type: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              >
                {UNIT_TYPES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Minimum Stock Level *
              </label>
              <input
                type="number"
                min={0}
                required
                value={medForm.minimum_stock_level}
                onChange={(e) => setMedForm({ ...medForm, minimum_stock_level: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Barcode (Optional)
              </label>
              <input
                type="text"
                value={medForm.barcode}
                onChange={(e) => setMedForm({ ...medForm, barcode: e.target.value })}
                placeholder="Optional SKU / EAN barcode"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Medicine Description
              </label>
              <textarea
                rows={3}
                value={medForm.description}
                onChange={(e) => setMedForm({ ...medForm, description: e.target.value })}
                placeholder="Storage conditions, dosage notes, or therapeutic indication..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setMedModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={medSaving}
              className="rounded-xl bg-[#172554] px-5 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
            >
              {medSaving ? "Saving..." : editingMed ? "Update Medicine" : "Save Medicine"}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Medicine Detail Modal */}
      <Modal
        isOpen={Boolean(viewMed)}
        onClose={() => setViewMed(null)}
        title={viewMed?.name || "Medicine Details"}
        subtitle={`${viewMed?.generic_name || ""} • ${viewMed?.brand || ""}`}
      >
        {viewMed && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Category</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">{viewMed.category_name}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Saleable Stock</p>
                <p className="text-sm font-bold text-teal-700 mt-0.5">
                  {viewMed.saleable_stock} {viewMed.unit_type}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Expired Held</p>
                <p className="text-sm font-bold text-red-600 mt-0.5">
                  {viewMed.expired_stock} {viewMed.unit_type}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Minimum Level</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {viewMed.minimum_stock_level} {viewMed.unit_type}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Barcode</p>
                <p className="text-sm font-mono text-slate-800 mt-0.5">{viewMed.barcode || "—"}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200/70">
                <p className="text-[11px] font-medium text-slate-500">Stock Health</p>
                <div className="mt-1">
                  <StatusBadge status={viewMed.stock_status} />
                </div>
              </div>
            </div>

            {viewMed.description && (
              <div className="rounded-xl border border-slate-200 p-3.5 bg-white">
                <p className="text-xs font-semibold text-slate-500 mb-1">Description</p>
                <p className="text-sm text-slate-700">{viewMed.description}</p>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const id = viewMed.id;
                  setViewMed(null);
                  navigate(`/batches?medicine=${id}`);
                }}
                className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                View / Add Batches
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Category Management Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => {
          setCatModalOpen(false);
          setEditingCat(null);
          setCatName("");
          setCatDesc("");
        }}
        title="Medicine Categories"
        subtitle="Organize your pharmacy stock into therapeutic or inventory groups"
      >
        <form onSubmit={handleSaveCategory} className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3 mb-5">
          <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <FolderPlus className="h-4 w-4 text-[#0D9488]" />
            {editingCat ? `Edit Category: ${editingCat.name}` : "Create New Category"}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Category name (e.g., Antibiotics)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            {editingCat && (
              <button
                type="button"
                onClick={() => {
                  setEditingCat(null);
                  setCatName("");
                  setCatDesc("");
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
              >
                Cancel Edit
              </button>
            )}
            <button
              type="submit"
              disabled={catSaving}
              className="rounded-lg bg-[#0D9488] px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {catSaving ? "Saving..." : editingCat ? "Update Category" : "Add Category"}
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {categories.length === 0 ? (
            <p className="p-4 text-sm text-slate-500 text-center">No categories added yet.</p>
          ) : (
            categories.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between gap-3 px-4 py-3 bg-white">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{cat.name}</p>
                  <p className="text-xs text-slate-500">
                    {cat.medicine_count} medicine(s) &bull; {cat.total_saleable_stock} saleable units
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(cat);
                      setCatName(cat.name);
                      setCatDesc(cat.description || "");
                    }}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteMedicine}
        title="Delete Medicine"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? All associated batches and transaction history for this medicine will also be removed.`}
        confirmLabel="Delete Medicine"
        loading={deleting}
      />
    </div>
  );
}
