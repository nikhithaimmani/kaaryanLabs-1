import React, { useCallback, useEffect, useState } from 'react';
import { Database, Link2, Save, Shield, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { FeedbackBanner, PageHeader } from '../components/ui.tsx';
import { ModulePermission, ROLE_LABELS, UserRole } from '../shared/types.ts';

export function SettingsPage({ permission }: { permission: ModulePermission }) {
  const [tab, setTab] = useState<'general' | 'rbac' | 'bulk' | 'audit' | 'erp'>('general');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [semester, setSemester] = useState('Odd Semester (Fall 2026)');
  const [baseFee, setBaseFee] = useState(14500);
  const [facultySubsidy, setFacultySubsidy] = useState(40);

  const [bulkType, setBulkType] = useState<'vehicles' | 'students'>('vehicles');
  const [bulkJson, setBulkJson] = useState(
    '[\n  { "registration_number": "KA-01-UE-4199", "vehicle_name": "Campus Coach Delta", "seating_capacity": 45, "fuel_type": "Diesel" }\n]'
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/settings');
      setData(res);
      if (res.settings?.academic_year) setAcademicYear(res.settings.academic_year);
      if (res.settings?.current_semester) setSemester(res.settings.current_semester);
      if (res.settings?.fee_rules?.baseSemesterFee) setBaseFee(res.settings.fee_rules.baseSemesterFee);
      if (res.settings?.fee_rules?.facultySubsidyPct) setFacultySubsidy(res.settings.fee_rules.facultySubsidyPct);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          academic_year: academicYear,
          current_semester: semester,
          fee_rules: {
            ...(data?.settings?.fee_rules || {}),
            baseSemesterFee: baseFee,
            facultySubsidyPct: facultySubsidy,
          },
        }),
      });
      setFeedback({ type: 'success', message: 'University transport configuration saved.' });
      await loadSettings();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(bulkJson);
      const res = await apiFetch<any>('/api/bulk/import', {
        method: 'POST',
        body: JSON.stringify({ entityType: bulkType, rows: parsed }),
      });
      setFeedback({
        type: 'success',
        message: `Bulk import completed: ${res.imported} records imported. ${res.errors?.length ? `(${res.errors.length} skipped)` : ''}`,
      });
      await loadSettings();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Invalid JSON array' });
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-xs text-slate-500">Loading ERP configuration...</div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings, Governance & ERP Integration"
        subtitle="Configure academic terms, fee rules, RBAC permissions, bulk data import, audit trails, and external ERP bridge."
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {([
          ['general', 'Academic & Fee Rules'],
          ['rbac', 'Roles & Permissions'],
          ['bulk', 'Bulk Import & Archives'],
          ['audit', 'Audit Trail'],
          ['erp', 'KaaryanLabs ERP Bridge'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'general' && (
        <form onSubmit={saveGeneral} className="rounded-lg border border-slate-200 bg-white p-6 space-y-5 text-xs max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700">Active Academic Year</label>
              <input type="text" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="mt-1 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Active Semester</label>
              <input type="text" value={semester} onChange={(e) => setSemester(e.target.value)} className="mt-1 w-full rounded border border-slate-200 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Base Semester Transport Fee (₹)</label>
              <input type="number" value={baseFee} onChange={(e) => setBaseFee(Number(e.target.value))} className="mt-1 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Faculty Transport Subsidy (%)</label>
              <input type="number" value={facultySubsidy} onChange={(e) => setFacultySubsidy(Number(e.target.value))} className="mt-1 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="font-semibold text-slate-800">Configured Campuses & Categories</div>
            <div><span className="text-slate-500">Campuses:</span> {(data?.settings?.campuses || []).join(' · ')}</div>
            <div><span className="text-slate-500">Vehicle Categories:</span> {(data?.settings?.vehicle_categories || []).join(' · ')}</div>
            <div><span className="text-slate-500">Backup Schedule:</span> {data?.settings?.backup_schedule?.frequency} (Retention: {data?.settings?.backup_schedule?.retentionDays} days)</div>
          </div>

          {permission.edit && (
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 font-medium text-white">
              <Save className="h-3.5 w-3.5" />
              Save Configuration
            </button>
          )}
        </form>
      )}

      {tab === 'rbac' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 overflow-x-auto">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
            <Shield className="h-4 w-4 text-blue-700" />
            Server-Enforced Role-Based Permission Matrix
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Vehicles</th>
                <th className="py-2 pr-4">Routes</th>
                <th className="py-2 pr-4">Allocations</th>
                <th className="py-2 pr-4">Fees</th>
                <th className="py-2 pr-4">Reports</th>
                <th className="py-2">Settings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(Object.values(UserRole) as UserRole[]).map((role) => {
                const m = data?.permissionsMatrix?.[role];
                const fmt = (p: any) => (p ? [p.view && 'V', p.create && 'C', p.edit && 'E', p.delete && 'D', p.approve && 'A'].filter(Boolean).join('/') || 'None' : 'None');
                return (
                  <tr key={role}>
                    <td className="py-2 pr-4 font-semibold text-slate-900">{ROLE_LABELS[role]}</td>
                    <td className="py-2 pr-4 font-mono">{fmt(m?.vehicles)}</td>
                    <td className="py-2 pr-4 font-mono">{fmt(m?.routes)}</td>
                    <td className="py-2 pr-4 font-mono">{fmt(m?.student_allocations)}</td>
                    <td className="py-2 pr-4 font-mono">{fmt(m?.fees)}</td>
                    <td className="py-2 pr-4 font-mono">{fmt(m?.reports)}</td>
                    <td className="py-2 font-mono">{fmt(m?.settings)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'bulk' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleBulkImport} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Upload className="h-4 w-4 text-blue-700" />
              Bulk JSON / Batch Import
            </div>
            <select value={bulkType} onChange={(e) => setBulkType(e.target.value as any)} className="w-full rounded border border-slate-200 px-3 py-2">
              <option value="vehicles">Bulk Vehicle Upload</option>
              <option value="students">Bulk Student Allocation</option>
            </select>
            <textarea rows={6} value={bulkJson} onChange={(e) => setBulkJson(e.target.value)} className="w-full rounded border border-slate-200 p-3 font-mono text-[11px]" />
            <button type="submit" disabled={!permission.edit} className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white disabled:opacity-40">
              Run Batch Import
            </button>
          </form>

          <div className="rounded-lg border border-slate-200 bg-white p-5 text-xs space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="h-4 w-4 text-slate-700" />
              Archived Fleet Records ({data?.archivedVehicles?.length || 0})
            </div>
            {(data?.archivedVehicles || []).length === 0 ? (
              <p className="text-slate-500">No archived vehicles.</p>
            ) : (
              data.archivedVehicles.map((v: any) => (
                <div key={v.vehicle_id} className="flex justify-between border-b border-slate-100 py-2">
                  <span className="font-mono">{v.registration_number} · {v.vehicle_name}</span>
                  <span className="text-slate-500">{v.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">System Audit Logs (Immutable Trail)</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">User & Role</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Entity</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.auditLogs || []).map((a: any) => (
                <tr key={a.log_id}>
                  <td className="py-2 pr-4 font-mono text-slate-500 whitespace-nowrap">{a.created_at}</td>
                  <td className="py-2 pr-4">{a.user_name} ({a.user_role})</td>
                  <td className="py-2 pr-4 font-mono font-semibold text-blue-700">{a.action}</td>
                  <td className="py-2 pr-4 font-mono">{a.entity_type}:{a.entity_id}</td>
                  <td className="py-2 text-slate-600">{a.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'erp' && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4 text-xs max-w-3xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Link2 className="h-4 w-4 text-blue-700" />
            External University ERP Integration Layer
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div><span className="text-slate-500">Current Mode:</span> <span className="font-semibold text-slate-900">{data?.integration?.mode}</span></div>
            <div><span className="text-slate-500">External ERP API:</span> {data?.integration?.erpBaseConfigured ? 'Connected' : 'Reference Cache Mode'}</div>
            <div><span className="text-slate-500">GPS Provider:</span> {data?.integration?.gpsProviderConfigured ? 'Connected' : 'Not Connected'}</div>
          </div>
          <p className="text-slate-600 leading-relaxed">{data?.integration?.documentation}</p>
          <div>
            <div className="font-semibold text-slate-800 mb-1.5">Linked ERP Adapter Contracts</div>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              {(data?.integration?.modulesLinked || []).map((m: string) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
