import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, Printer, Search } from "lucide-react";
import { reportService } from "../services/alertService";
import { medicineService } from "../services/medicineService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import { EmptyState, LoadingState } from "../components/StateViews";
import StatusBadge from "../components/StatusBadge";

const REPORT_TABS = [
  { id: "inventory", label: "Complete Inventory" },
  { id: "available_stock", label: "Available Stock" },
  { id: "upcoming_expiry", label: "Upcoming Expiry" },
  { id: "critical_expiry", label: "Critical Expiry" },
  { id: "expired", label: "Expired Batches" },
  { id: "low_stock", label: "Low Stock" },
  { id: "stock_history", label: "Stock Adjustment History" },
];

export default function ReportsPage() {
  const toast = useToast();

  const [reportType, setReportType] = useState("inventory");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");

  const [categories, setCategories] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState("");

  useEffect(() => {
    medicineService.listCategories().then(setCategories).catch(() => {});
  }, []);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const params = { type: reportType };
      if (categoryFilter) params.category = categoryFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (search.trim()) params.search = search.trim();

      const data = await reportService.getReport(params);
      setReport(data);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to generate report."));
    } finally {
      setLoading(false);
    }
  }, [reportType, categoryFilter, startDate, endDate, search, toast]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleExport = async (format) => {
    setExporting(format);
    try {
      const params = { type: reportType, export: format };
      if (categoryFilter) params.category = categoryFilter;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (search.trim()) params.search = search.trim();

      const blob = await reportService.exportReportBlob(params);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${reportType}_report.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${reportType}_report.${format}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, `Failed to export ${format.toUpperCase()} report.`));
    } finally {
      setExporting("");
    }
  };

  const renderCellValue = (key, val) => {
    if (key === "status" || key === "expiry_status") {
      return <StatusBadge status={val} />;
    }
    if (key === "quantity_change") {
      return (
        <span className={`font-bold ${Number(val) >= 0 ? "text-emerald-600" : "text-red-600"}`}>
          {Number(val) >= 0 ? `+${val}` : val}
        </span>
      );
    }
    return val ?? "—";
  };

  return (
    <div className="space-y-5">
      {/* Report Type Selector & Export Toolbar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card space-y-4 no-print">
        <div className="flex flex-wrap gap-2">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                reportType === tab.id
                  ? "bg-[#172554] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine, batch, reason..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
            aria-label="Report start date"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
            aria-label="Report end date"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            All reports are compiled directly from live MySQL inventory &amp; batch records.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
            <button
              type="button"
              onClick={() => handleExport("xlsx")}
              disabled={Boolean(exporting)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting === "xlsx" ? "Exporting..." : "Export Excel (.xlsx)"}
            </button>
            <button
              type="button"
              onClick={() => handleExport("pdf")}
              disabled={Boolean(exporting)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#172554] px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting === "pdf" ? "Exporting..." : "Export PDF"}
            </button>
          </div>
        </div>
      </div>

      {/* Report Output */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Compiling pharmacy report from database..." />
        ) : !report ? null : (
          <>
            <div className="border-b border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h2 className="text-base font-bold text-slate-900">{report.title}</h2>
                <p className="text-xs text-slate-500">Generated on {report.generated_on}</p>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-semibold text-slate-700">
                  Records: {report.summary.total_records}
                </span>
                {report.summary.total_units !== undefined && (
                  <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-semibold text-teal-700">
                    Total Units: {report.summary.total_units}
                  </span>
                )}
                {report.summary.total_stock_value !== undefined && (
                  <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-semibold text-[#172554]">
                    Value: {report.summary.currency_symbol}
                    {report.summary.total_stock_value.toLocaleString()}
                  </span>
                )}
                {report.summary.total_saleable_units !== undefined && (
                  <span className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 font-semibold text-teal-700">
                    Saleable Units: {report.summary.total_saleable_units}
                  </span>
                )}
              </div>
            </div>

            {report.rows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={FileText}
                  title="No records matched this report"
                  description="Adjust your date range, category, or search filters to view records."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      {report.columns.map((col) => (
                        <th key={col.key} className="px-4 py-3 whitespace-nowrap">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        {report.columns.map((col) => (
                          <td key={col.key} className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {renderCellValue(col.key, row[col.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
