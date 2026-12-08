import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  UserPlus,
} from "lucide-react";
import { alertService } from "../services/alertService";
import { authService } from "../services/authService";
import { extractErrorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import ConfirmDialog from "../components/ConfirmDialog";
import Modal from "../components/Modal";
import { LoadingState } from "../components/StateViews";

export default function SettingsPage() {
  const { refreshOwnerProfile } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);

  const [settingsForm, setSettingsForm] = useState({
    upcoming_expiry_days: 90,
    warning_expiry_days: 30,
    critical_expiry_days: 7,
    currency_symbol: "₹",
    auto_refresh_alerts_on_dashboard: true,
    low_stock_alert_enabled: true,
    enable_email_alerts: false,
    alert_recipient_email: "",
    smtp_host: "",
    smtp_port: 587,
    smtp_username: "",
    smtp_password: "",
    has_smtp_password: false,
    smtp_use_tls: true,
  });

  const [profileForm, setProfileForm] = useState({
    username: "",
    email: "",
    full_name: "",
    pharmacy_name: "",
    phone: "",
    license_number: "",
    gst_number: "",
    address: "",
  });

  const [pwdForm, setPwdForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [showPwd, setShowPwd] = useState(false);

  const [admins, setAdmins] = useState([]);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminModalKey, setAdminModalKey] = useState(0);
  const [adminInputsUnlocked, setAdminInputsUnlocked] = useState(false);
  const [adminForm, setAdminForm] = useState({
    username: "",
    full_name: "",
    email: "",
    phone: "",
    password: "",
    confirm_password: "",
  });
  const [showAdminPwd, setShowAdminPwd] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [deleteAdminTarget, setDeleteAdminTarget] = useState(null);
  const [deletingAdmin, setDeletingAdmin] = useState(false);

  const openAdminModal = () => {
    setAdminForm({
      username: "",
      full_name: "",
      email: "",
      phone: "",
      password: "",
      confirm_password: "",
    });
    setShowAdminPwd(false);
    setAdminInputsUnlocked(false);
    setAdminModalKey((k) => k + 1);
    setAdminModalOpen(true);
  };

  const closeAdminModal = () => {
    setAdminModalOpen(false);
    setShowAdminPwd(false);
    setAdminInputsUnlocked(false);
    setAdminForm({
      username: "",
      full_name: "",
      email: "",
      phone: "",
      password: "",
      confirm_password: "",
    });
  };

  const loadAdmins = useCallback(async () => {
    try {
      const data = await authService.listAdmins();
      setAdmins(data);
    } catch {
      // Handled gracefully
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([alertService.getSettings(), authService.getProfile(), authService.listAdmins()])
      .then(([sys, prof, adminList]) => {
        if (!active) return;
        setSettingsForm((prev) => ({
          ...prev,
          ...sys,
          smtp_password: "",
        }));
        setProfileForm({
          username: prof.username || "",
          email: prof.email || "",
          full_name: prof.full_name || "",
          pharmacy_name: prof.pharmacy_name || "",
          phone: prof.phone || "",
          license_number: prof.license_number || "",
          gst_number: prof.gst_number || "",
          address: prof.address || "",
        });
        setAdmins(adminList || []);
      })
      .catch((err) => toast.error(extractErrorMessage(err, "Failed to load settings.")))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [toast]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const up = Number(settingsForm.upcoming_expiry_days);
    const warn = Number(settingsForm.warning_expiry_days);
    const crit = Number(settingsForm.critical_expiry_days);
    if (!(0 <= crit && crit < warn && warn < up)) {
      toast.error("Thresholds must satisfy: 0 <= Critical Days < Warning Days < Upcoming Days.");
      return;
    }

    setSavingSettings(true);
    try {
      const payload = {
        upcoming_expiry_days: up,
        warning_expiry_days: warn,
        critical_expiry_days: crit,
        currency_symbol: settingsForm.currency_symbol || "₹",
        auto_refresh_alerts_on_dashboard: settingsForm.auto_refresh_alerts_on_dashboard,
        low_stock_alert_enabled: settingsForm.low_stock_alert_enabled,
        enable_email_alerts: settingsForm.enable_email_alerts,
        alert_recipient_email: settingsForm.alert_recipient_email.trim(),
        smtp_host: settingsForm.smtp_host.trim(),
        smtp_port: Number(settingsForm.smtp_port) || 587,
        smtp_username: settingsForm.smtp_username.trim(),
        smtp_use_tls: settingsForm.smtp_use_tls,
      };
      if (settingsForm.smtp_password) {
        payload.smtp_password = settingsForm.smtp_password;
      }
      const updated = await alertService.updateSettings(payload);
      setSettingsForm((prev) => ({ ...prev, ...updated, smtp_password: "" }));
      window.dispatchEvent(new Event("medvault:alerts-updated"));
      toast.success("Alert thresholds and notification settings saved.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update settings."));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authService.updateProfile({
        email: profileForm.email.trim(),
        full_name: profileForm.full_name.trim(),
        pharmacy_name: profileForm.pharmacy_name.trim(),
        phone: profileForm.phone.trim(),
        license_number: profileForm.license_number.trim(),
        gst_number: profileForm.gst_number.trim(),
        address: profileForm.address.trim(),
      });
      await refreshOwnerProfile();
      toast.success("Pharmacy owner profile updated.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update profile."));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.new_password.length < 8) {
      toast.error("New password must be at least 8 characters long.");
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      toast.error("New passwords do not match.");
      return;
    }
    setSavingPwd(true);
    try {
      const res = await authService.changePassword(pwdForm);
      setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
      toast.success(res.detail);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to change password."));
    } finally {
      setSavingPwd(false);
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    if (!adminForm.username.trim()) {
      toast.error("Admin ID / username is required.");
      return;
    }
    if (adminForm.password.length < 8) {
      toast.error("Password must be at least 8 characters long.");
      return;
    }
    if (adminForm.password !== adminForm.confirm_password) {
      toast.error("Passwords do not match.");
      return;
    }

    setSavingAdmin(true);
    try {
      const created = await authService.createAdmin({
        username: adminForm.username.trim(),
        full_name: adminForm.full_name.trim(),
        email: adminForm.email.trim(),
        phone: adminForm.phone.trim(),
        password: adminForm.password,
        confirm_password: adminForm.confirm_password,
      });
      toast.success(`Admin account "${created.username}" created with full admin access.`);
      setAdminModalOpen(false);
      setAdminForm({
        username: "",
        full_name: "",
        email: "",
        phone: "",
        password: "",
        confirm_password: "",
      });
      await loadAdmins();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Could not create admin account."));
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (adminItem) => {
    try {
      const updated = await authService.updateAdminStatus(adminItem.id, !adminItem.is_active);
      toast.success(
        `Admin "${updated.username}" is now ${updated.is_active ? "Active" : "Disabled"}.`
      );
      await loadAdmins();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update admin status."));
    }
  };

  const handleDeleteAdmin = async () => {
    if (!deleteAdminTarget) return;
    setDeletingAdmin(true);
    try {
      await authService.deleteAdmin(deleteAdminTarget.id);
      toast.success(`Removed admin "${deleteAdminTarget.username}".`);
      setDeleteAdminTarget(null);
      await loadAdmins();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to delete admin account."));
    } finally {
      setDeletingAdmin(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading system configuration and owner profile..." />;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Alert Thresholds & Optional Email Config */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
            <Sliders className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Expiry Alert Thresholds &amp; Automation</h2>
            <p className="text-xs text-slate-500">
              Configure remaining-day cutoffs used across dashboard alerts, expiry monitor, and notifications.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Upcoming Expiry (Days)
            </label>
            <input
              type="number"
              min={3}
              required
              value={settingsForm.upcoming_expiry_days}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, upcoming_expiry_days: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Warning Expiry (Days)
            </label>
            <input
              type="number"
              min={2}
              required
              value={settingsForm.warning_expiry_days}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, warning_expiry_days: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Critical Expiry (Days)
            </label>
            <input
              type="number"
              min={0}
              required
              value={settingsForm.critical_expiry_days}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, critical_expiry_days: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Currency Symbol
            </label>
            <input
              type="text"
              maxLength={10}
              value={settingsForm.currency_symbol}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, currency_symbol: e.target.value })
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settingsForm.auto_refresh_alerts_on_dashboard}
              onChange={(e) =>
                setSettingsForm({
                  ...settingsForm,
                  auto_refresh_alerts_on_dashboard: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
            />
            Auto-refresh expiry alerts when Dashboard loads
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settingsForm.low_stock_alert_enabled}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, low_stock_alert_enabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
            />
            Enable low-stock &amp; zero-stock alerts
          </label>
        </div>

        {/* Optional Email Notifications */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={settingsForm.enable_email_alerts}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, enable_email_alerts: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
            />
            Enable Optional Email Alert Notifications (SMTP)
          </label>

          {settingsForm.enable_email_alerts && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="email"
                placeholder="Alert recipient email"
                value={settingsForm.alert_recipient_email}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, alert_recipient_email: e.target.value })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="SMTP Host (e.g., smtp.gmail.com)"
                value={settingsForm.smtp_host}
                onChange={(e) => setSettingsForm({ ...settingsForm, smtp_host: e.target.value })}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="number"
                placeholder="SMTP Port (587)"
                value={settingsForm.smtp_port}
                onChange={(e) => setSettingsForm({ ...settingsForm, smtp_port: e.target.value })}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="SMTP Username"
                value={settingsForm.smtp_username}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, smtp_username: e.target.value })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                type="password"
                placeholder={
                  settingsForm.has_smtp_password
                    ? "SMTP Password saved (leave blank to keep)"
                    : "SMTP App Password"
                }
                value={settingsForm.smtp_password}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, smtp_password: e.target.value })
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={settingsForm.smtp_use_tls}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, smtp_use_tls: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#0D9488]"
                />
                Use STARTTLS
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 rounded-xl bg-[#172554] px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingSettings ? "Saving..." : "Save Alert Settings"}
          </button>
        </div>
      </form>

      {/* Owner & Pharmacy Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-950/10 text-[#172554]">
            <Building2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Pharmacy &amp; Owner Profile</h2>
            <p className="text-xs text-slate-500">
              Single-owner identity shown on header badges and generated PDF/Excel reports.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              disabled
              value={profileForm.username}
              className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Email *</label>
            <input
              type="email"
              required
              value={profileForm.email}
              onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Full Name *</label>
            <input
              type="text"
              required
              value={profileForm.full_name}
              onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pharmacy Name *</label>
            <input
              type="text"
              required
              value={profileForm.pharmacy_name}
              onChange={(e) => setProfileForm({ ...profileForm, pharmacy_name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={profileForm.phone}
              onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Drug License Number</label>
            <input
              type="text"
              value={profileForm.license_number}
              onChange={(e) => setProfileForm({ ...profileForm, license_number: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">GST / Tax ID</label>
            <input
              type="text"
              value={profileForm.gst_number}
              onChange={(e) => setProfileForm({ ...profileForm, gst_number: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pharmacy Address</label>
            <input
              type="text"
              value={profileForm.address}
              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      {/* Change Password */}
      <form
        onSubmit={handleChangePassword}
        autoComplete="off"
        className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <KeyRound className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Owner Password Security</h2>
              <p className="text-xs text-slate-500">Update your administrator login password.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPwd((p) => !p)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showPwd ? "Hide" : "Show"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Current Password *
            </label>
            <input
              type={showPwd ? "text" : "password"}
              name="current_admin_password"
              autoComplete="current-password"
              required
              value={pwdForm.current_password}
              onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Password *
            </label>
            <input
              type={showPwd ? "text" : "password"}
              name="new_admin_password"
              autoComplete="new-password"
              required
              value={pwdForm.new_password}
              onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm New Password *
            </label>
            <input
              type={showPwd ? "text" : "password"}
              name="confirm_new_admin_password"
              autoComplete="new-password"
              required
              value={pwdForm.confirm_password}
              onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPwd}
            className="rounded-xl bg-[#172554] px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
          >
            {savingPwd ? "Updating..." : "Update Password"}
          </button>
        </div>
      </form>

      {/* Admin Accounts Management */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Admin Accounts Management</h2>
              <p className="text-xs text-slate-500">
                Add additional Admin accounts; any Admin listed here can sign in with full Admin privileges.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAdminModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            Add New Admin
          </button>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {admins.map((item) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-white"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900">{item.username}</p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      item.is_primary_owner
                        ? "bg-[#172554] text-white"
                        : "bg-[#172554]/10 text-[#172554]"
                    }`}
                  >
                    {item.role}
                  </span>
                  {item.is_current_user && (
                    <span className="rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
                      Current Session
                    </span>
                  )}
                  {!item.is_active && (
                    <span className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                      Disabled
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {item.full_name}
                  {item.email ? ` • ${item.email}` : ""}
                  {item.last_login
                    ? ` • Last login: ${new Date(item.last_login).toLocaleString()}`
                    : " • Never logged in"}
                </p>
              </div>

              {item.is_primary_owner ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 shrink-0">
                  <Lock className="h-3.5 w-3.5 text-[#172554]" />
                  Protected Owner
                </span>
              ) : item.is_current_user ? (
                <span className="text-[11px] font-medium text-slate-400 shrink-0">
                  Active session (cannot self-delete)
                </span>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleAdminActive(item)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {item.is_active ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteAdminTarget(item)}
                    className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                    title="Delete admin account"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Add New Admin Modal */}
      <Modal
        isOpen={adminModalOpen}
        onClose={closeAdminModal}
        title="Add New Admin Account"
        subtitle="The new user will have full ADMIN / OWNER permissions across the entire pharmacy system."
        size="md"
      >
        <form key={adminModalKey} onSubmit={handleCreateAdmin} autoComplete="off" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admin ID / Username *
              </label>
              <input
                type="text"
                name={`new_admin_id_${adminModalKey}`}
                autoComplete="off"
                data-lpignore="true"
                readOnly={!adminInputsUnlocked}
                onFocus={() => setAdminInputsUnlocked(true)}
                onPointerDown={() => setAdminInputsUnlocked(true)}
                required
                value={adminForm.username}
                onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
                placeholder="e.g., Arjun@2026"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                name={`new_admin_fullname_${adminModalKey}`}
                autoComplete="off"
                readOnly={!adminInputsUnlocked}
                onFocus={() => setAdminInputsUnlocked(true)}
                onPointerDown={() => setAdminInputsUnlocked(true)}
                value={adminForm.full_name}
                onChange={(e) => setAdminForm({ ...adminForm, full_name: e.target.value })}
                placeholder="e.g., Arjun Kumar"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                name={`new_admin_email_${adminModalKey}`}
                autoComplete="off"
                readOnly={!adminInputsUnlocked}
                onFocus={() => setAdminInputsUnlocked(true)}
                onPointerDown={() => setAdminInputsUnlocked(true)}
                value={adminForm.email}
                onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                placeholder="admin@pharmacy.local"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone (Optional)
              </label>
              <input
                type="text"
                name={`new_admin_phone_${adminModalKey}`}
                autoComplete="off"
                readOnly={!adminInputsUnlocked}
                onFocus={() => setAdminInputsUnlocked(true)}
                onPointerDown={() => setAdminInputsUnlocked(true)}
                value={adminForm.phone}
                onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })}
                placeholder="+91 ..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password *
              </label>
              <div className="relative">
                <input
                  type={showAdminPwd ? "text" : "password"}
                  name={`new_admin_pwd_${adminModalKey}`}
                  autoComplete="new-password"
                  data-lpignore="true"
                  readOnly={!adminInputsUnlocked}
                  onFocus={() => setAdminInputsUnlocked(true)}
                  onPointerDown={() => setAdminInputsUnlocked(true)}
                  required
                  value={adminForm.password}
                  onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-slate-300 px-3 pr-9 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPwd((p) => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showAdminPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirm Password *
              </label>
              <input
                type={showAdminPwd ? "text" : "password"}
                name={`new_admin_pwd_confirm_${adminModalKey}`}
                autoComplete="new-password"
                data-lpignore="true"
                readOnly={!adminInputsUnlocked}
                onFocus={() => setAdminInputsUnlocked(true)}
                onPointerDown={() => setAdminInputsUnlocked(true)}
                required
                value={adminForm.confirm_password}
                onChange={(e) => setAdminForm({ ...adminForm, confirm_password: e.target.value })}
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#0D9488] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={closeAdminModal}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAdmin}
              className="rounded-xl bg-[#172554] px-5 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
            >
              {savingAdmin ? "Creating..." : "Create Admin"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteAdminTarget)}
        onClose={() => setDeleteAdminTarget(null)}
        onConfirm={handleDeleteAdmin}
        title="Remove Admin Account"
        message={`Are you sure you want to remove admin "${deleteAdminTarget?.username}"? They will no longer be able to sign in.`}
        confirmLabel="Remove Admin"
        loading={deletingAdmin}
      />
    </div>
  );
}
