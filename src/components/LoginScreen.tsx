import React, { useEffect, useState } from 'react';
import { Bus, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { AuthUser, ModuleKey, ModulePermission, ROLE_LABELS, UserRole } from '../shared/types.ts';

interface DemoAccount {
  id: string;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  department: string;
  linked_entity_id: string | null;
}

export function LoginScreen({
  onLoginSuccess,
}: {
  onLoginSuccess: (user: AuthUser, permissions: Record<ModuleKey, ModulePermission>) => void;
}) {
  const [username, setUsername] = useState('transportmgr');
  const [password, setPassword] = useState('erp-demo-2026');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [showClaimAdmin, setShowClaimAdmin] = useState(false);
  const [claimForm, setClaimForm] = useState({ username: '', fullName: '', email: '', password: '' });

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts || []))
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        permissions: Record<ModuleKey, ModulePermission>;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user, res.permissions);
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        permissions: Record<ModuleKey, ModulePermission>;
      }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify(claimForm),
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user, res.permissions);
    } catch (err: any) {
      setError(err.message || 'Could not create Super Admin account');
    } finally {
      setLoading(false);
    }
  };

  const quickSignIn = async (acct: DemoAccount) => {
    setUsername(acct.username);
    setPassword('erp-demo-2026');
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        permissions: Record<ModuleKey, ModulePermission>;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: acct.username, password: 'erp-demo-2026' }),
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user, res.permissions);
    } catch (err: any) {
      setError(err.message || 'Demo sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Auth Card */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-7">
          <div className="flex items-center gap-3 pb-5 border-b border-slate-200">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#0F2140] text-white">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-semibold text-slate-900">University ERP</div>
              <div className="text-xs text-slate-500">Transport Management System</div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between">
            <h1 className="text-lg font-semibold text-slate-900">
              {showClaimAdmin ? 'Claim Super Admin Account' : 'Authorized ERP Sign In'}
            </h1>
            <button
              type="button"
              onClick={() => {
                setShowClaimAdmin((v) => !v);
                setError('');
              }}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              {showClaimAdmin ? 'Back to Sign In' : 'Create Admin'}
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          {!showClaimAdmin ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">ERP Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F2140] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#162B50] disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {loading ? 'Verifying Session...' : 'Sign In to Transport ERP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleClaimAdmin} className="mt-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={claimForm.fullName}
                  onChange={(e) => setClaimForm({ ...claimForm, fullName: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">University Email</label>
                <input
                  type="email"
                  required
                  value={claimForm.email}
                  onChange={(e) => setClaimForm({ ...claimForm, email: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Username</label>
                <input
                  type="text"
                  required
                  value={claimForm.username}
                  onChange={(e) => setClaimForm({ ...claimForm, username: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={claimForm.password}
                  onChange={(e) => setClaimForm({ ...claimForm, password: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                Create Super Admin
              </button>
            </form>
          )}

          <p className="mt-5 text-xs leading-relaxed text-slate-500">
            Session tokens are verified on every API route with strict role-based permission checks across all 8 university roles.
          </p>
        </div>

        {/* Right Demo Role Selector */}
        <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-7">
          <div className="flex flex-col gap-1 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">DEMO DATA · Role-Based Access Accounts</h2>
              <p className="text-xs text-slate-500">
                Select any university role to test server-enforced permissions and scoped views.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">Self-Contained Integration Mode</span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {demoAccounts.map((acct) => (
              <button
                key={acct.id}
                type="button"
                disabled={loading}
                onClick={() => quickSignIn(acct)}
                className="flex flex-col justify-between rounded-md border border-slate-200 bg-slate-50/50 p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{ROLE_LABELS[acct.role]}</span>
                  <UserCheck className="h-4 w-4 text-blue-700 shrink-0" />
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {acct.full_name} · <span className="font-mono">{acct.username}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500 truncate">
                  {acct.department} {acct.linked_entity_id ? `· ID: ${acct.linked_entity_id}` : ''}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
