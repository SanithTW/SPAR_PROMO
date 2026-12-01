import React, { useEffect, useState } from 'react';
import { PageHeader } from '../components/layout/PageHeader.js';
import { Input } from '../components/common/Input.js';
import { Button } from '../components/common/Button.js';
import { useAuth } from '../contexts/AuthContext.js';
import { getRoleTheme } from '../utils/roleTheme.js';
import {
  changePasswordApi,
  getMyPreferencesApi,
  updateMyPreferencesApi,
} from '../services/authService.js';
import { Shield, Database, Bell, CheckCircle2, KeyRound, AlertCircle } from 'lucide-react';

export const Settings: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const roleTheme = getRoleTheme(user?.role);

  const [emailAlerts, setEmailAlerts] = useState(user?.emailAlerts !== false);
  const [inAppAlerts, setInAppAlerts] = useState(user?.inAppAlerts !== false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    getMyPreferencesApi()
      .then((prefs) => {
        if (!active) return;
        setInAppAlerts(prefs.inAppAlerts);
        setEmailAlerts(prefs.emailAlerts);
      })
      .catch(() => {
        // Fallback to user payload values if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    setPrefsError(null);
    setSavedNotice(false);
    try {
      const updated = await updateMyPreferencesApi({ inAppAlerts, emailAlerts });
      setInAppAlerts(updated.inAppAlerts);
      setEmailAlerts(updated.emailAlerts);
      await refreshUser();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setPrefsError(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (newPassword.length < 6) {
      setPwdFeedback({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setChangingPwd(true);
    try {
      await changePasswordApi(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdFeedback({ type: 'success', text: 'Your password has been updated.' });
    } catch (err) {
      setPwdFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to change password.',
      });
    } finally {
      setChangingPwd(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Account & System Settings"
        description="User preferences, password security, and retail governance profile."
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Settings' }]}
      />

      {/* Profile Card */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className={`h-1 w-full bg-gradient-to-r ${roleTheme.accentBar}`} />
        <div className="p-6 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#007D32]" /> User Profile Information
            </h3>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${roleTheme.badgeClass}`}
            >
              {roleTheme.label} · {roleTheme.badge}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="First Name" defaultValue={user?.firstName} disabled />
            <Input label="Last Name" defaultValue={user?.lastName} disabled />
            <Input label="Email Address" defaultValue={user?.email} disabled />
            <Input label="Assigned Role" defaultValue={user?.role} disabled />
          </div>

          <div>
            <Input
              label="Department Assignment"
              defaultValue={
                user?.department
                  ? `${user.department.name} (${user.department.code})`
                  : 'Cross-Department / Enterprise'
              }
              disabled
            />
          </div>
        </div>
      </section>

      {/* Change Password Card */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <form onSubmit={handleChangePassword} className="p-6 sm:p-7 space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2 pb-3 border-b border-slate-100">
            <KeyRound className="w-4 h-4 text-[#007D32]" /> Security & Password
          </h3>

          {pwdFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                pwdFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {pwdFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#007D32]" />
              ) : (
                <AlertCircle className="w-4 h-4 text-[#E31B23]" />
              )}
              <span>{pwdFeedback.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input
              type="password"
              label="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              type="password"
              label="New Password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <Input
              type="password"
              label="Confirm New Password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <Button type="submit" variant="outline" size="sm" isLoading={changingPwd}>
              Update Password
            </Button>
          </div>
        </form>
      </section>

      {/* System Governance Card */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-6 sm:p-7 space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2 pb-3 border-b border-slate-100">
            <Database className="w-4 h-4 text-[#007D32]" /> Promotional Workflow Rules
          </h3>

          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-4 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80">
              <div>
                <p className="font-bold text-slate-900">Final Approval Authority</p>
                <p className="text-slate-500 mt-0.5">
                  Department Head sign-off releases promo directly to Marketing
                </p>
              </div>
              <span className="px-2.5 py-1 bg-emerald-50 text-[#007D32] border border-emerald-200 font-bold text-[11px] rounded-lg whitespace-nowrap">
                Department Head
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80">
              <div>
                <p className="font-bold text-slate-900">Director Stage Exclusion</p>
                <p className="text-slate-500 mt-0.5">
                  Director approval layer has been permanently eliminated
                </p>
              </div>
              <span className="px-2.5 py-1 bg-slate-100 text-slate-700 border border-slate-200 font-bold text-[11px] rounded-lg whitespace-nowrap">
                Bypassed / Removed
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80">
              <div>
                <p className="font-bold text-slate-900">Rejection Protocol</p>
                <p className="text-slate-500 mt-0.5">
                  Requires Head comment and routes back to Staff submitter
                </p>
              </div>
              <span className="px-2.5 py-1 bg-red-50 text-[#E31B23] border border-red-200 font-bold text-[11px] rounded-lg whitespace-nowrap">
                Enforced
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Notifications Card */}
      <section className="bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#007D32]" /> Notifications & Alerts
            </h3>
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#007D32]">
                <CheckCircle2 className="w-3.5 h-3.5" /> Preferences saved
              </span>
            )}
          </div>

          {prefsError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-900">
              {prefsError}
            </div>
          )}

          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 cursor-pointer hover:bg-slate-50 transition">
              <div>
                <p className="text-xs font-bold text-slate-900">In-App Workflow Alerts</p>
                <p className="text-[11px] text-slate-500">
                  Real-time bell notifications for submissions, approvals, and returns
                </p>
              </div>
              <input
                type="checkbox"
                checked={inAppAlerts}
                onChange={(e) => setInAppAlerts(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#007D32] focus:ring-[#007D32]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 cursor-pointer hover:bg-slate-50 transition">
              <div>
                <p className="text-xs font-bold text-slate-900">Email Digest Summaries</p>
                <p className="text-[11px] text-slate-500">
                  Notifications for pending Head reviews and Marketing release events
                </p>
              </div>
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#007D32] focus:ring-[#007D32]"
              />
            </label>
          </div>

          <div className="pt-1">
            <Button variant="primary" size="sm" onClick={handleSavePreferences} isLoading={savingPrefs}>
              Save Preferences
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
};
