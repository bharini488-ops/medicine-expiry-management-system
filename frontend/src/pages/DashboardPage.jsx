import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Boxes,
  Clock,
  PackageCheck,
  PackageX,
  Pill,
  Plus,
  RefreshCw,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { alertService } from "../services/alertService";
import { extractErrorMessage } from "../services/api";
import { useToast } from "../context/ToastContext";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import { EmptyState, LoadingState } from "../components/StateViews";
import { startAlarmSound, stopAlarmSound, unlockAudioContext } from "../utils/alarmAudio";

export default function DashboardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeAlertTab, setActiveAlertTab] = useState("7d");
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [todayAlarmOpen, setTodayAlarmOpen] = useState(false);
  const [alarmSoundActive, setAlarmSoundActive] = useState(false);
  const [userMutedAlarm, setUserMutedAlarm] = useState(false);

  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const loadDashboard = useCallback(
    async ({ resetAlarmAck = false } = {}) => {
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      try {
        const payload = await alertService.getDashboard();
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;

        setData(payload);
        setBannerDismissed(false);
        window.dispatchEvent(new Event("medvault:alerts-updated"));

        const expiringToday = (payload?.alerts?.expiring_7_days || []).filter(
          (b) => b.remaining_days === 0
        );
        if (expiringToday.length > 0) {
          if (resetAlarmAck) {
            setUserMutedAlarm(false);
          }
          setTodayAlarmOpen(true);
          const playing = await startAlarmSound();
          if (isMountedRef.current && seq === fetchSeqRef.current) {
            setAlarmSoundActive(playing);
          } else {
            stopAlarmSound();
          }
        } else {
          setTodayAlarmOpen(false);
          stopAlarmSound();
          setAlarmSoundActive(false);
        }
      } catch (err) {
        if (isMountedRef.current) {
          toast.error(extractErrorMessage(err, "Unable to load dashboard analytics."));
        }
      } finally {
        if (isMountedRef.current) {
          setLoading(false);
        }
      }
    },
    [toast]
  );

  useEffect(() => {
    isMountedRef.current = true;
    loadDashboard({ resetAlarmAck: true });
    return () => {
      isMountedRef.current = false;
      fetchSeqRef.current += 1;
      stopAlarmSound();
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (!todayAlarmOpen || alarmSoundActive || userMutedAlarm) return undefined;
    const resumeOnGesture = async (e) => {
      // Never restart alarm when clicking any button / alarm control
      if (e.target?.closest?.("button, [data-alarm-control]")) return;
      const ok = await unlockAudioContext();
      if (ok && isMountedRef.current) {
        const playing = await startAlarmSound();
        setAlarmSoundActive(playing);
      }
    };
    window.addEventListener("pointerdown", resumeOnGesture, { once: true });
    window.addEventListener("keydown", resumeOnGesture, { once: true });
    return () => {
      window.removeEventListener("pointerdown", resumeOnGesture);
      window.removeEventListener("keydown", resumeOnGesture);
    };
  }, [todayAlarmOpen, alarmSoundActive, userMutedAlarm]);

  if (loading && !data) {
    return <LoadingState message="Calculating live inventory and batch expiry analytics..." />;
  }

  if (!data) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Dashboard unavailable"
        description="Could not retrieve live inventory records from the server."
        action={
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-xl bg-[#172554] px-4 py-2 text-sm font-semibold text-white"
          >
            Retry
          </button>
        }
      />
    );
  }

  const cards = data.summary_cards;
  const thresholds = data.thresholds;
  const charts = data.charts;
  const alerts = data.alerts;

  const summaryItems = [
    {
      label: "Total Medicines",
      value: cards.total_medicines,
      hint: "Catalog items",
      icon: Pill,
      accent: "bg-[#172554]/10 text-[#172554]",
      onClick: () => navigate("/medicines"),
    },
    {
      label: "Total Stock Quantity",
      value: cards.total_stock_quantity,
      hint: `${cards.expired_stock_quantity} expired excluded`,
      icon: PackageCheck,
      accent: "bg-teal-50 text-[#0D9488]",
      onClick: () => navigate("/batches"),
    },
    {
      label: "Near Expiry Medicines",
      value: cards.near_expiry_medicines,
      hint: `${thresholds.critical_expiry_days + 1}-${thresholds.upcoming_expiry_days} days left`,
      icon: Clock,
      accent: "bg-amber-50 text-amber-600",
      onClick: () => navigate("/expiry-alerts?status=WARNING"),
    },
    {
      label: "Critical Expiry",
      value: cards.critical_expiry_medicines,
      hint: `0-${thresholds.critical_expiry_days} days left`,
      icon: AlertTriangle,
      accent: "bg-orange-50 text-orange-600",
      onClick: () => navigate("/expiry-alerts?status=CRITICAL"),
    },
    {
      label: "Expired Medicines",
      value: cards.expired_medicines,
      hint: `${cards.expired_stock_quantity} units held`,
      icon: ShieldAlert,
      accent: "bg-red-50 text-red-600",
      onClick: () => navigate("/expiry-alerts?status=EXPIRED"),
    },
    {
      label: "Out of Stock",
      value: cards.out_of_stock_medicines,
      hint: `${cards.low_stock_medicines} low stock`,
      icon: PackageX,
      accent: "bg-rose-50 text-rose-600",
      onClick: () => navigate("/medicines?stock_status=OUT_OF_STOCK"),
    },
  ];

  const alertTabs = [
    {
      id: "7d",
      label: `Within ${thresholds.critical_expiry_days} Days`,
      count: alerts.expiring_7_days.length,
      pillClass: "bg-orange-100 text-orange-700",
      rows: alerts.expiring_7_days,
      type: "batch",
    },
    {
      id: "30d",
      label: `Within ${thresholds.warning_expiry_days} Days`,
      count: alerts.expiring_30_days.length,
      pillClass: "bg-amber-100 text-amber-700",
      rows: alerts.expiring_30_days,
      type: "batch",
    },
    {
      id: "90d",
      label: `Within ${thresholds.upcoming_expiry_days} Days`,
      count: alerts.expiring_90_days.length,
      pillClass: "bg-teal-100 text-teal-700",
      rows: alerts.expiring_90_days,
      type: "batch",
    },
    {
      id: "expired",
      label: "Already Expired",
      count: alerts.expired_batches.length,
      pillClass: "bg-red-100 text-red-700",
      rows: alerts.expired_batches,
      type: "batch",
    },
    {
      id: "zero",
      label: "Zero Stock",
      count: alerts.zero_stock_medicines.length,
      pillClass: "bg-rose-100 text-rose-700",
      rows: alerts.zero_stock_medicines,
      type: "zero",
    },
  ];

  const currentTab = alertTabs.find((t) => t.id === activeAlertTab) || alertTabs[0];
  const expiredBatches = alerts.expired_batches || [];
  const criticalBatches = alerts.expiring_7_days || [];
  const todayExpiringBatches = criticalBatches.filter((b) => b.remaining_days === 0);

  const handleDismissTodayAlarm = () => {
    stopAlarmSound();
    setUserMutedAlarm(true);
    setAlarmSoundActive(false);
    setTodayAlarmOpen(false);
  };

  const handleTodayAlarmOk = (medicineId) => {
    stopAlarmSound();
    setUserMutedAlarm(true);
    setAlarmSoundActive(false);
    setTodayAlarmOpen(false);
    const targetMedicineId = medicineId || todayExpiringBatches[0]?.medicine_id;
    if (targetMedicineId) {
      navigate(`/batches?medicine=${targetMedicineId}`);
    } else {
      navigate("/expiry-alerts?status=CRITICAL");
    }
  };

  const jumpToAlertTab = (tabId) => {
    setActiveAlertTab(tabId);
    const el = document.getElementById("dashboard-alert-table");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Automatic Expiry Evaluation Active
          </p>
          <p className="text-sm text-slate-600 mt-0.5">
            Thresholds: Upcoming &le;{thresholds.upcoming_expiry_days}d &bull; Warning &le;
            {thresholds.warning_expiry_days}d &bull; Critical &le;{thresholds.critical_expiry_days}d
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadDashboard({ resetAlarmAck: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-card"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={() => navigate("/medicines?action=new")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-card"
          >
            <Plus className="h-3.5 w-3.5 text-[#0D9488]" />
            Add Medicine
          </button>
          <button
            type="button"
            onClick={() => navigate("/batches?action=new")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#172554] px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-900 shadow-card"
          >
            <Boxes className="h-3.5 w-3.5" />
            Add Batch Stock
          </button>
        </div>
      </div>

      {/* Prominent Expired / Critical Medicine Alert Banner */}
      {!bannerDismissed && expiredBatches.length > 0 && (
        <div
          role="alert"
          className="relative rounded-2xl border border-red-200 bg-red-50/95 p-4 sm:p-5 shadow-card"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pr-7">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    Expired Alert
                  </span>
                  <h2 className="text-sm sm:text-base font-bold text-red-950">
                    {expiredBatches.length} Expired Medicine Batch{expiredBatches.length > 1 ? "es" : ""} Detected ({cards.expired_stock_quantity} Units Held)
                  </h2>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-red-900">
                  Affected:{" "}
                  <span className="font-semibold">
                    {expiredBatches
                      .slice(0, 3)
                      .map(
                        (b) =>
                          `${b.medicine_name} (Batch ${b.batch_number}, ${Math.abs(b.remaining_days)}d overdue)`
                      )
                      .join(" • ")}
                    {expiredBatches.length > 3 ? ` • +${expiredBatches.length - 3} more` : ""}
                  </span>
                </p>
                <p className="mt-1 text-xs text-red-700">
                  Expired batches are excluded from saleable stock and blocked from dispensing.
                  {criticalBatches.length > 0 &&
                    ` Also: ${criticalBatches.length} batch(es) critically expiring within ${thresholds.critical_expiry_days} days.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => jumpToAlertTab("expired")}
                className="rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100/70 transition-colors"
              >
                View Below
              </button>
              <button
                type="button"
                onClick={() => navigate("/expiry-alerts?status=EXPIRED")}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 shadow-sm transition-colors"
              >
                Inspect &amp; Dispose Expired
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss expired medicine banner"
            className="absolute right-3 top-3 rounded-lg p-1 text-red-500 hover:bg-red-100 hover:text-red-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!bannerDismissed && expiredBatches.length === 0 && criticalBatches.length > 0 && (
        <div
          role="alert"
          className="relative rounded-2xl border border-orange-200 bg-orange-50/95 p-4 sm:p-5 shadow-card"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pr-7">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-orange-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    Critical Expiry
                  </span>
                  <h2 className="text-sm sm:text-base font-bold text-orange-950">
                    {criticalBatches.length} Batch{criticalBatches.length > 1 ? "es" : ""} Expiring Within {thresholds.critical_expiry_days} Days
                  </h2>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-orange-900">
                  {criticalBatches
                    .slice(0, 3)
                    .map((b) => `${b.medicine_name} (Batch ${b.batch_number}, ${b.remaining_days}d left)`)
                    .join(" • ")}
                  {criticalBatches.length > 3 ? ` • +${criticalBatches.length - 3} more` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => jumpToAlertTab("7d")}
                className="rounded-xl border border-orange-300 bg-white px-3.5 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100/70"
              >
                View Below
              </button>
              <button
                type="button"
                onClick={() => navigate("/expiry-alerts?status=CRITICAL")}
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 shadow-sm"
              >
                Open Critical Monitor
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss critical expiry banner"
            className="absolute right-3 top-3 rounded-lg p-1 text-orange-500 hover:bg-orange-100 hover:text-orange-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 6 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {summaryItems.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card hover:shadow-elevated hover:border-slate-300 transition-all duration-150"
            >
              <div className="flex items-center justify-between">
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.accent}`}>
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors" />
              </div>
              <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
                {card.value.toLocaleString()}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-slate-700">{card.label}</p>
              <p className="mt-1 text-[11px] text-slate-500">{card.hint}</p>
            </button>
          );
        })}
      </div>

      {/* 4 Recharts Analytics Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Monthly Stock Overview */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Monthly Stock Overview</h2>
              <p className="text-xs text-slate-500">Stock-in vs stock-out units over the last 6 months</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthly_stock_overview} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 8px 20px -4px rgb(15 23 42 / 0.1)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="stock_in" name="Stock In" fill="#0D9488" radius={[6, 6, 0, 0]} />
                <Bar dataKey="stock_out" name="Stock Out" fill="#172554" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Medicine Expiry Distribution */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Medicine Expiry Distribution</h2>
            <p className="text-xs text-slate-500">Active batches grouped by expiry urgency tier</p>
          </div>
          <div className="h-64">
            {charts.expiry_distribution.every((d) => d.batches === 0) ? (
              <EmptyState
                icon={Boxes}
                title="No active batches recorded"
                description="Add medicine batches to visualize expiry distribution across tiers."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.expiry_distribution.filter((d) => d.batches > 0)}
                    dataKey="batches"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {charts.expiry_distribution
                      .filter((d) => d.batches > 0)
                      .map((entry) => (
                        <Cell key={entry.status} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, _name, item) => [
                      `${value} batch(es) • ${item.payload.quantity} units`,
                      item.payload.name,
                    ]}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Category-Wise Medicine Stock */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Category-Wise Medicine Stock</h2>
            <p className="text-xs text-slate-500">Saleable units across therapeutic categories</p>
          </div>
          <div className="h-64">
            {charts.category_stock.length === 0 ? (
              <EmptyState
                icon={Pill}
                title="No categories populated"
                description="Create categories and medicines to see stock breakdown."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.category_stock} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: "12px", border: "1px solid #e2e8f0" }}
                  />
                  <Bar dataKey="stock_quantity" name="Saleable Units" fill="#172554" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Upcoming Expiry Summary */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Upcoming Expiry Summary</h2>
            <p className="text-xs text-slate-500">Unit quantities across remaining-days windows</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.upcoming_expiry_summary} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: "12px", border: "1px solid #e2e8f0" }} />
                <Bar dataKey="quantity" name="Units" radius={[6, 6, 0, 0]}>
                  {charts.upcoming_expiry_summary.map((entry, idx) => {
                    const palette = ["#dc2626", "#ea580c", "#d97706", "#0d9488", "#16a34a"];
                    return <Cell key={entry.bucket} fill={palette[idx % palette.length]} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Dashboard Expiry & Stock Alerts Table */}
      <div
        id="dashboard-alert-table"
        className="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden"
      >
        <div className="border-b border-slate-200 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Live Expiry &amp; Zero-Stock Alerts</h2>
            <p className="text-xs text-slate-500">
              Immediate actionable inventory alerts ordered by earliest expiry date
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {alertTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveAlertTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeAlertTab === tab.id
                    ? "bg-[#172554] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[11px] font-bold ${
                    activeAlertTab === tab.id ? "bg-white/20 text-white" : tab.pillClass
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {currentTab.rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={PackageCheck}
                title={`No items in "${currentTab.label}"`}
                description="Your pharmacy inventory currently has zero alerts in this category."
              />
            </div>
          ) : currentTab.type === "zero" ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Medicine</th>
                  <th className="px-5 py-3">Generic / Brand</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Min Stock Level</th>
                  <th className="px-5 py-3">Saleable Stock</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentTab.rows.map((med) => (
                  <tr key={med.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{med.name}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {med.generic_name} &bull; {med.brand}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{med.category_name}</td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {med.minimum_stock_level} {med.unit_type}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status="OUT_OF_STOCK" labelOverride="0 Saleable" />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/batches?action=new&medicine=${med.id}`)}
                        className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                      >
                        Restock Batch
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Medicine Name</th>
                  <th className="px-5 py-3">Batch Number</th>
                  <th className="px-5 py-3">Quantity</th>
                  <th className="px-5 py-3">Expiry Date</th>
                  <th className="px-5 py-3">Remaining Days</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentTab.rows.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{item.medicine_name}</p>
                      <p className="text-xs text-slate-500">
                        {item.brand} &bull; {item.category_name}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                      {item.batch_number}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-800">
                      {item.available_quantity} {item.unit_type}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">{item.expiry_date}</td>
                    <td className="px-5 py-3.5 font-semibold">
                      {item.remaining_days < 0 ? (
                        <span className="text-red-600">{Math.abs(item.remaining_days)}d overdue</span>
                      ) : item.remaining_days === 0 ? (
                        <span className="text-orange-600">Expires today</span>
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
                        onClick={() => navigate(`/batches?medicine=${item.medicine_id}`)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Manage Batch
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Today Expiring Medicine Alarm Popup */}
      <Modal
        isOpen={todayAlarmOpen && todayExpiringBatches.length > 0}
        onClose={handleDismissTodayAlarm}
        title="Medicine Expiring Today — Immediate Action"
        subtitle="Audio alarm is active until acknowledged. Click OK to open the expiring medicine batch."
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white animate-pulse">
                <BellRing className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-orange-950">
                  {todayExpiringBatches.length} Batch{todayExpiringBatches.length > 1 ? "es" : ""} Expiring Today
                </p>
                <p className="text-xs text-orange-800 mt-0.5">
                  Review stock immediately to sell prior to cutoff or quarantine for disposal.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-alarm-control="true"
              onClick={async () => {
                if (alarmSoundActive) {
                  stopAlarmSound();
                  setUserMutedAlarm(true);
                  setAlarmSoundActive(false);
                } else {
                  setUserMutedAlarm(false);
                  const playing = await startAlarmSound();
                  setAlarmSoundActive(playing);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 shrink-0"
            >
              {alarmSoundActive ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Mute
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Play Alarm
                </>
              )}
            </button>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden max-h-64 overflow-y-auto">
            {todayExpiringBatches.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-4 py-3 bg-white"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.medicine_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Batch{" "}
                    <span className="font-mono font-semibold text-slate-800">
                      {item.batch_number}
                    </span>{" "}
                    &bull; {item.available_quantity} {item.unit_type} &bull; Expires Today (
                    {item.expiry_date})
                  </p>
                </div>
                <button
                  type="button"
                  data-alarm-control="true"
                  onClick={() => handleTodayAlarmOk(item.medicine_id)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  Open
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-alarm-control="true"
              onClick={handleDismissTodayAlarm}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Dismiss &amp; Mute
            </button>
            <button
              type="button"
              data-alarm-control="true"
              onClick={() => handleTodayAlarmOk(todayExpiringBatches[0]?.medicine_id)}
              className="rounded-xl bg-[#172554] px-5 py-2 text-sm font-semibold text-white hover:bg-navy-900 shadow-sm"
            >
              OK &mdash; Go to Expiring Medicine
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
