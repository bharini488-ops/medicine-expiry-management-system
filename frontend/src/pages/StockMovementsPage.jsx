import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Search } from "lucide-react";
import { inventoryService } from "../services/inventoryService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Pagination from "../components/Pagination";
import { EmptyState, LoadingState } from "../components/StateViews";

export default function StockMovementsPage() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [txType, setTxType] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (search.trim()) params.search = search.trim();
      if (txType) params.transaction_type = txType;
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;

      const data = await inventoryService.listTransactions(params);
      setRows(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load stock movement history."));
    } finally {
      setLoading(false);
    }
  }, [page, search, txType, startDate, endDate, toast]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  return (
    <div className="space-y-5">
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
              placeholder="Search medicine, batch, reason..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={txType}
            onChange={(e) => {
              setTxType(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Movement Types</option>
            <option value="STOCK_IN">Stock In</option>
            <option value="SALE_OUT">Sale / Dispense Out</option>
            <option value="ADJUSTMENT_ADD">Adjustment (+)</option>
            <option value="ADJUSTMENT_SUB">Adjustment (-)</option>
            <option value="EXPIRED_DISPOSAL">Expired Stock Disposal</option>
            <option value="RETURN">Supplier Return</option>
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
            aria-label="Start date"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
            aria-label="End date"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Loading stock movement audit ledger..." />
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ArrowLeftRight}
              title="No stock movements found"
              description="Stock-in entries, sales, adjustments, and expired disposals appear here."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3.5">Date &amp; Time</th>
                    <th className="px-5 py-3.5">Medicine</th>
                    <th className="px-5 py-3.5">Batch No.</th>
                    <th className="px-5 py-3.5">Movement Type</th>
                    <th className="px-5 py-3.5">Qty Change</th>
                    <th className="px-5 py-3.5">Balance Transition</th>
                    <th className="px-5 py-3.5">Reason / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(tx.created_at).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">{tx.medicine_name}</td>
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                        {tx.batch_number}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          {tx.transaction_type_display}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-bold">
                        <span className={tx.quantity_change >= 0 ? "text-emerald-600" : "text-red-600"}>
                          {tx.quantity_change >= 0 ? `+${tx.quantity_change}` : tx.quantity_change}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {tx.previous_quantity} &rarr; <strong className="text-slate-900">{tx.new_quantity}</strong>{" "}
                        {tx.unit_type}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        <p className="font-medium text-slate-800">{tx.reason}</p>
                        {tx.reference_note && <p className="text-slate-400">{tx.reference_note}</p>}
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
