import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, MailCheck, RefreshCw, Search } from "lucide-react";
import { alertService } from "../services/alertService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Pagination from "../components/Pagination";
import StatusBadge from "../components/StatusBadge";
import { EmptyState, LoadingState } from "../components/StateViews";

export default function NotificationsPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [readFilter, setReadFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page };
      if (readFilter !== "") params.is_read = readFilter;
      if (typeFilter) params.alert_type = typeFilter;
      if (search.trim()) params.search = search.trim();

      const data = await alertService.listNotifications(params);
      setRows(data.results || []);
      setTotalCount(data.count || 0);
      setUnreadCount(data.unread_count || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to load notifications."));
    } finally {
      setLoading(false);
    }
  }, [page, readFilter, typeFilter, search, toast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleToggleRead = async (notif) => {
    try {
      await alertService.markRead(notif.id, !notif.is_read);
      await loadNotifications();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not update notification status."));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await alertService.markAllRead();
      toast.success("All notifications marked as read.");
      await loadNotifications();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to mark all as read."));
    }
  };

  const handleRefreshScan = async () => {
    try {
      const res = await alertService.refreshAlerts(false);
      await loadNotifications();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
      toast.success(`Alerts refreshed (new: ${res.created}, resolved: ${res.resolved}).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to refresh alerts."));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-red-50 border border-red-200 px-3 py-1 text-xs font-semibold text-red-700">
            {unreadCount} Unread Alert(s)
          </span>
          <span className="text-xs text-slate-500">
            Duplicate alerts are automatically suppressed across dashboard reloads.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshScan}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#0D9488]" />
            Scan Now
          </button>
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#172554] px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search notifications..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={readFilter}
            onChange={(e) => {
              setReadFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Statuses (Read &amp; Unread)</option>
            <option value="false">Unread Only</option>
            <option value="true">Read Only</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-[#0D9488] focus:outline-none"
          >
            <option value="">All Alert Types</option>
            <option value="CRITICAL_EXPIRY">Critical Expiry</option>
            <option value="WARNING_EXPIRY">Warning Expiry</option>
            <option value="UPCOMING_EXPIRY">Upcoming Expiry</option>
            <option value="EXPIRED">Expired Batch</option>
            <option value="LOW_STOCK">Low Stock</option>
            <option value="OUT_OF_STOCK">Out of Stock</option>
          </select>
        </div>
      </div>

      {/* Notifications List */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden">
        {loading ? (
          <LoadingState message="Loading alert notifications..." />
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Bell}
              title="No notifications matched"
              description="You are all caught up! Alerts appear automatically when batches approach expiry or stock drops low."
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {rows.map((notif) => (
                <div
                  key={notif.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 transition-colors ${
                    notif.is_read ? "bg-white" : "bg-teal-50/40"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!notif.is_read && (
                        <span className="h-2 w-2 rounded-full bg-[#0D9488]" title="Unread" />
                      )}
                      <StatusBadge
                        status={
                          notif.alert_type === "CRITICAL_EXPIRY"
                            ? "CRITICAL"
                            : notif.alert_type === "WARNING_EXPIRY"
                            ? "WARNING"
                            : notif.alert_type === "UPCOMING_EXPIRY"
                            ? "UPCOMING"
                            : notif.alert_type
                        }
                        labelOverride={notif.alert_type_display}
                      />
                      {notif.is_resolved && (
                        <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                          Resolved
                        </span>
                      )}
                      <span className="text-xs text-slate-400">
                        {new Date(notif.created_at).toLocaleString()}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">{notif.title}</h3>
                    <p className="text-sm text-slate-600">{notif.message}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {notif.medicine && (
                      <button
                        type="button"
                        onClick={() => navigate(`/batches?medicine=${notif.medicine}`)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Inspect Stock
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleRead(notif)}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        notif.is_read
                          ? "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          : "bg-[#0D9488] text-white hover:bg-teal-700"
                      }`}
                    >
                      <MailCheck className="h-3.5 w-3.5" />
                      {notif.is_read ? "Mark Unread" : "Mark Read"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <Pagination page={page} totalCount={totalCount} pageSize={20} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
