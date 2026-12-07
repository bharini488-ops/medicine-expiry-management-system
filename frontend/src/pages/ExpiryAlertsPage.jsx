import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, RefreshCw, Search } from "lucide-react";
import { alertService } from "../services/alertService";
import { medicineService } from "../services/medicineService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Pagination from "../components/Pagination";
import StatusBadge from "../components/StatusBadge";
import { EmptyState, LoadingState } from "../components/StateViews";

const STATUS_PILLS = [
  { id: "AT_RISK", label: "All At-Risk (<=90d & Expired)" },
  { id: "EXPIRED", label: "Expired" },
  { id: "CRITICAL", label: "Critical (0-7d)" },
  { id: "WARNING", label: "Warning (8-30d)" },
  { id: "UPCOMING", label: "Upcoming (31-90d)" },
  { id: "NORMAL", label: "Normal (>90d)" },
  { id: "", label: "All Active Batches" },
];

export default function ExpiryAlertsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") ?? "AT_RISK");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    medicineService.listCategories().then(setCategories).catch(() => {});
  }, []);

  const loadMonitor = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (statusFilter) params.status = statusFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (search.trim()) params.search = search.trim();
      const data = await alertService.getExpiryMonitor(params);
      setRows(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load expiry monitor."));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, categoryFilter, search, toast]);

  useEffect(() => {
    loadMonitor();
  }, [loadMonitor]);

  const handleScanNow = async () => {
    setScanning(true);
    try {
      const res = await alertService.refreshAlerts(false);
      await loadMonitor();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
      toast.success(`Scan complete. Created ${res.created}, resolved ${res.resolved} alert(s).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Expiry scan failed."));
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Automatic batch-by-batch calculation using <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">remaining_days = expiry_date - current_date</code>.
        </p>
        <button
          type="button"
          onClick={handleScanNow}
          disabled={scanning}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
          Recalculate Expiry Alerts
        </button>
      </div>

      {/* Status Filter Pills */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card space-y-3">
        <div className="flex flex-wrap gap-2">
          {STATUS_PILLS.map((pill) => (
            <button
              key={pill.id || "all"}
              type="button"
              onClick={() => {
                setStatusFilter(pill.id);
                setPage(1);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === pill.id
                  ? "bg-[#172554] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by medicine, generic, batch, or supplier..."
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
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Evaluating batch expiry dates..." />
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={CalendarClock}
              title="No matching batches in this expiry filter"
              description="Try switching to another expiry tier or adding batch stock."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5">Medicine</th>
                    <th className="px-5 py-3.5">Batch No.</th>
                    <th className="px-5 py-3.5">Category</th>
                    <th className="px-5 py-3.5">Quantity</th>
                    <th className="px-5 py-3.5">Expiry Date</th>
                    <th className="px-5 py-3.5">Remaining Days</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{item.medicine_name}</p>
                        <p className="text-xs text-slate-500">{item.brand}</p>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                        {item.batch_number}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{item.category_name}</td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        {item.available_quantity} {item.unit_type}
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">{item.expiry_date}</td>
                      <td className="px-5 py-3.5 font-semibold">
                        {item.remaining_days < 0 ? (
                          <span className="text-red-600">{Math.abs(item.remaining_days)}d overdue</span>
                        ) : item.remaining_days === 0 ? (
                          <span className="text-orange-600">Today</span>
                        ) : (
                          <span className="text-slate-800">{item.remaining_days} days</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={item.expiry_status} />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/batches?medicine=${item.medicine}`)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Manage Batch
                        </button>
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
    </div>
  );
}
