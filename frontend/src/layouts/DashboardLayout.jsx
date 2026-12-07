import React, { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Boxes,
  CalendarClock,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  RefreshCw,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { alertService } from "../services/alertService";
import { extractErrorMessage } from "../services/api";
import ConfirmDialog from "../components/ConfirmDialog";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/medicines", label: "Medicines", icon: Pill },
  { to: "/batches", label: "Batches & Stock", icon: Boxes },
  { to: "/expiry-alerts", label: "Expiry Monitor", icon: CalendarClock },
  { to: "/stock-movements", label: "Stock Movements", icon: ArrowLeftRight },
  { to: "/notifications", label: "Notifications", icon: Bell, showBadge: true },
  { to: "/reports", label: "Reports & Export", icon: FileSpreadsheet },
  { to: "/settings", label: "Settings & Profile", icon: Settings },
];

const PAGE_TITLES = {
  "/dashboard": { title: "Pharmacy Dashboard", subtitle: "Real-time inventory health & expiry risk overview" },
  "/medicines": { title: "Medicine Catalog", subtitle: "Manage master medicines, categories, and reorder thresholds" },
  "/batches": { title: "Batch & Stock Control", subtitle: "Track individual batches, expiry dates, and stock levels" },
  "/expiry-alerts": { title: "Automatic Expiry Monitor", subtitle: "Batch-by-batch remaining days & threshold monitoring" },
  "/stock-movements": { title: "Stock Movement Ledger", subtitle: "Complete audit history of stock additions, sales, and disposals" },
  "/notifications": { title: "Notification Center", subtitle: "Expiry warnings, expired batch alerts, and low-stock notices" },
  "/reports": { title: "Reports & Analytics", subtitle: "Filterable pharmacy reports with PDF, Excel, and Print support" },
  "/settings": { title: "Settings & Owner Profile", subtitle: "Alert thresholds, SMTP email preferences, and owner security" },
};

export default function DashboardLayout() {
  const { owner, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [criticalCount, setCriticalCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadUnreadCount = useCallback(async () => {
    try {
      const data = await alertService.getUnreadCount();
      setUnreadCount(data.unread_count || 0);
      setCriticalCount(data.critical_active_count || 0);
    } catch {
      // Fail silently in navbar polling
    }
  }, []);

  useEffect(() => {
    loadUnreadCount();
    const handler = () => loadUnreadCount();
    window.addEventListener("medvault:alerts-updated", handler);
    const interval = setInterval(loadUnreadCount, 60000);
    return () => {
      window.removeEventListener("medvault:alerts-updated", handler);
      clearInterval(interval);
    };
  }, [loadUnreadCount]);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await alertService.refreshAlerts(false);
      await loadUnreadCount();
      window.dispatchEvent(new Event("medvault:alerts-updated"));
      toast.success(
        `Scanned batches on ${res.checked_on}. New alerts: ${res.created}, Resolved: ${res.resolved}.`,
        "Expiry Check Complete"
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to refresh alerts."));
    } finally {
      setSyncing(false);
    }
  };

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    await logout();
    setLoggingOut(false);
    setLogoutConfirmOpen(false);
    toast.info("You have been signed out securely.", "Signed Out");
    navigate("/login", { replace: true });
  };

  const currentMeta = PAGE_TITLES[location.pathname] || {
    title: "MedVault Rx",
    subtitle: "Pharmacy Inventory & Expiry Management",
  };

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const renderSidebarContent = () => (
    <div className="flex h-full max-h-screen flex-col overflow-hidden bg-[#172554] text-slate-100">
      {/* Brand Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D9488] text-white shadow-sm">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-white">MedVault Rx</p>
            <p className="truncate text-[11px] font-medium text-teal-200/90">
              Expiry &amp; Inventory Suite
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 min-h-0 space-y-1 overflow-y-auto px-3 py-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-xl px-3.5 py-2 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-[#0D9488] text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.showBadge && unreadCount > 0 && (
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Owner Footer */}
      <div className="shrink-0 border-t border-white/10 p-3.5">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-500/20 text-teal-300">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {owner?.full_name || owner?.username || "Pharmacy Owner"}
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {owner?.pharmacy_name || "Single-Owner Admin"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-red-500/20 hover:border-red-400/40 hover:text-white transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Secure Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 sm:px-6 py-3.5 no-print">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg sm:text-xl font-bold text-slate-900">
                  {currentMeta.title}
                </h1>
                <p className="hidden sm:block truncate text-xs text-slate-500">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span className="hidden md:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600">
                {todayFormatted}
              </span>

              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                title="Recalculate expiry alerts now"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-teal-600 ${syncing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Sync Alerts</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/notifications")}
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 transition-colors"
                aria-label="Open Notifications"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#172554] text-[11px] font-bold text-white">
                  {(owner?.full_name || "O")[0].toUpperCase()}
                </div>
                <div className="leading-tight">
                  <p className="text-xs font-semibold text-slate-800 max-w-[110px] truncate">
                    {owner?.full_name || "Owner"}
                  </p>
                  <p className="text-[10px] font-medium text-teal-700">
                    {criticalCount > 0 ? `${criticalCount} critical alert(s)` : "Owner Admin"}
                  </p>
                </div>
              </button>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        isOpen={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={handleConfirmLogout}
        title="Sign Out of MedVault Rx"
        message="Are you sure you want to end your current pharmacy owner session?"
        confirmLabel="Sign Out"
        confirmVariant="primary"
        loading={loggingOut}
      />
    </div>
  );
}
