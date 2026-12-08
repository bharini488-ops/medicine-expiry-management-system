import React, { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { authService } from "../services/authService";
import { extractErrorMessage } from "../services/api";
import { unlockAudioContext } from "../utils/alarmAudio";

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || "/dashboard";

  const [mode, setMode] = useState("login"); // login | forgot | reset
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // Password reset state
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    if (!identifier.trim()) {
      setErrorMsg("Please enter your owner email or username.");
      return;
    }
    if (!password) {
      setErrorMsg("Please enter your password.");
      return;
    }

    setSubmitting(true);
    unlockAudioContext();
    try {
      await login({
        identifier: identifier.trim(),
        password,
        remember_me: rememberMe,
      });
      toast.success("Welcome back to MedVault Rx.", "Signed In");
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, "Invalid credentials. Please verify and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    if (!identifier.trim()) {
      setErrorMsg("Enter your registered owner email or username.");
      return;
    }
    setSubmitting(true);
    unlockAudioContext();
    try {
      const res = await authService.forgotPassword(identifier.trim());
      setInfoMsg(res.detail);
      setMode("reset");
      toast.info("Verification code dispatched.", "Check Email / Console");
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, "Unable to process password reset request."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");

    if (!resetOtp.trim() || resetOtp.trim().length !== 6) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    unlockAudioContext();
    try {
      const res = await authService.resetPassword({
        identifier: identifier.trim(),
        otp: resetOtp.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      toast.success(res.detail, "Password Updated");
      setMode("login");
      setPassword("");
      setResetOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setInfoMsg("Password updated successfully. Sign in with your new password.");
    } catch (err) {
      setErrorMsg(extractErrorMessage(err, "Failed to reset password."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="relative lg:w-[48%] bg-[#172554] text-white p-8 sm:p-12 flex flex-col justify-between overflow-hidden">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-2.5 border border-white/10">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0D9488] text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight">MedVault Rx</span>
              <span className="block text-[11px] text-teal-200">Single-Owner Pharmacy Control</span>
            </div>
          </div>

          <div className="mt-10 max-w-lg">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
              Medicine Expiry Alert &amp; Pharmacy Inventory Management System
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed">
              Dedicated control center for independent pharmacy owners to monitor batch-wise expiry dates, prevent expired stock dispensing, and maintain reliable inventory visibility.
            </p>
          </div>

          <div className="mt-10 grid gap-4 max-w-lg">
            <div className="flex items-start gap-3.5 rounded-xl bg-white/5 border border-white/10 p-4">
              <CalendarCheck className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Automated 90 / 30 / 7-Day Expiry Engine</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Monitors every medicine batch independently and flags upcoming, warning, critical, and expired batches automatically.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl bg-white/5 border border-white/10 p-4">
              <ShieldCheck className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Expired Stock Protection</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Automatically excludes expired batches from available saleable stock while preserving records for audits and disposal.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5 rounded-xl bg-white/5 border border-white/10 p-4">
              <TrendingUp className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Live MySQL Analytics &amp; Reports</p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Export inventory, expiry, low-stock, and movement reports to PDF, Excel, or print-ready layouts.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative z-10 mt-10 text-xs text-slate-400">
          Authorized Pharmacy Owner Access Only &bull; Role: ADMIN / OWNER
        </p>
      </div>

      {/* Right Login / Recovery Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl bg-white p-7 sm:p-9 shadow-elevated border border-slate-200/90">
          {mode === "login" && (
            <>
              <div className="mb-6">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-semibold text-teal-700">
                  <Lock className="h-3.5 w-3.5" />
                  Owner Portal
                </span>
                <h2 className="mt-3 text-2xl font-bold text-slate-900">Sign in to Pharmacy</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your administrator credentials to access your pharmacy inventory.
                </p>
              </div>

              {errorMsg && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-700">
                  <CheckCircle2 className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Email or Username
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-slate-400" />
                    <input
                      id="identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="owner@pharmacy.local or username"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0D9488] focus:ring-teal-500"
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg("");
                      setInfoMsg("");
                      setMode("forgot");
                    }}
                    className="text-sm font-semibold text-[#0D9488] hover:text-teal-700"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-xl bg-[#172554] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-900/30 disabled:opacity-60 transition-colors"
                >
                  {submitting ? "Signing in..." : "Sign In to Dashboard"}
                </button>
              </form>
            </>
          )}

          {mode === "forgot" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg("");
                  setInfoMsg("");
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Sign In
              </button>
              <h2 className="text-2xl font-bold text-slate-900">Recover Owner Password</h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter your owner email or username. A 6-digit verification code will be sent to your registered email.
              </p>

              {errorMsg && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleForgotSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="recover-ident" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Owner Email or Username
                  </label>
                  <input
                    id="recover-ident"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="owner@pharmacy.local"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#0D9488] px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  {submitting ? "Sending Verification Code..." : "Send Verification Code"}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("reset")}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Already have a 6-digit code? Enter it
                </button>
              </form>
            </>
          )}

          {mode === "reset" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg("");
                }}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-5"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Sign In
              </button>
              <h2 className="text-2xl font-bold text-slate-900">Set New Owner Password</h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter the 6-digit verification code and choose a strong new password.
              </p>

              {infoMsg && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-3 text-xs text-teal-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                  <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleResetSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Email or Username
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0D9488] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    6-Digit Verification Code
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value)}
                      placeholder="123456"
                      className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm tracking-widest focus:border-[#0D9488] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full rounded-xl border border-slate-300 px-3.5 pr-10 py-2.5 text-sm focus:border-[#0D9488] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0D9488] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#172554] px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60"
                >
                  {submitting ? "Updating Password..." : "Reset Password"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
