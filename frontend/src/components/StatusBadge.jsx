import React from "react";

const STATUS_MAP = {
  NORMAL: {
    label: "Normal",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  UPCOMING: {
    label: "Upcoming (31-90d)",
    classes: "bg-teal-50 text-teal-700 border-teal-200",
    dot: "bg-teal-500",
  },
  WARNING: {
    label: "Warning (8-30d)",
    classes: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  CRITICAL: {
    label: "Critical (0-7d)",
    classes: "bg-orange-50 text-orange-700 border-orange-200",
    dot: "bg-orange-500",
  },
  EXPIRED: {
    label: "Expired",
    classes: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-500",
  },
  LOW_STOCK: {
    label: "Low Stock",
    classes: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  OUT_OF_STOCK: {
    label: "Out of Stock",
    classes: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-500",
  },
  INFO: {
    label: "Info",
    classes: "bg-teal-50 text-teal-700 border-teal-200",
    dot: "bg-teal-500",
  },
};

export default function StatusBadge({ status, labelOverride }) {
  const key = String(status || "NORMAL").toUpperCase();
  const cfg = STATUS_MAP[key] || {
    label: key,
    classes: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {labelOverride || cfg.label}
    </span>
  );
}
