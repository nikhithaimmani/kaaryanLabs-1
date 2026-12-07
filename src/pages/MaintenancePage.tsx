import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Wrench } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, KpiCard, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function MaintenancePage({ permission }: { permission: ModulePermission }) {
  const [tab, setTab] = useState<'requests' | 'history'>('requests');
  const [data, setData] = useState<{ requests: any[]; records: any[] }>({ requests: [], records: [] });
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    vehicle_id: 'VEH-002',
    request_type: 'Preventive',
    service_category: 'Oil Change',
    reported_fault: '',
    description: '',
    priority: 'Medium',
    workshop_name: 'Campus Fleet Workshop',
    start_date: '2026-12-07',
    expected_completion: '2026-12-09',
    estimated_cost: 8500,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mnt, vehs] = await Promise.all([
        apiFetch<{ requests: any[]; records: any[] }>('/api/maintenance'),
        apiFetch<any[]>('/api/vehicles').catch(() => []),
      ]);
      setData(mnt);
      setVehicles(vehs);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const pending = data.requests.filter((r) => r.approval_status !== 'Completed' && r.approval_status !== 'Rejected').length;
    const completed = data.requests.filter((r) => r.approval_status === 'Completed').length;
    const spend = data.requests.reduce((s, r) => s + Number(r.actual_cost || r.estimated_cost || 0), 0);
    const inWorkshop = vehicles.filter((v) => v.status === 'Under Maintenance').length;
    return { pending, completed, spend, inWorkshop };
  }, [data, vehicles]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/maintenance', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({ type: 'success', message: 'Maintenance request logged.' });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const updateStatus = async (reqRow: any, approval_status: string) => {
    try {
      await apiFetch(`/api/maintenance/${reqRow.request_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          approval_status,
          actual_cost: approval_status === 'Completed' ? reqRow.actual_cost || reqRow.estimated_cost : reqRow.actual_cost,
        }),
      });
      setFeedback({ type: 'success', message: `Maintenance ${reqRow.request_id} updated to ${approval_status}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const reqCols: TableColumn<any>[] = [
    { key: 'id', label: 'Request ID', render: (r) => <span className="font-mono text-xs">{r.request_id}</span> },
    {
      key: 'vehicle',
      label: 'Vehicle & Type',
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900">{r.registration_number}</div>
          <div className="text-[11px] text-slate-500">{r.request_type} · {r.service_category}</div>
        </div>
      ),
    },
    { key: 'fault', label: 'Reported Fault', render: (r) => <span className="text-xs text-slate-700">{r.reported_fault}</span> },
    { key: 'priority', label: 'Priority', render: (r) => <StatusText status={r.priority} /> },
    {
      key: 'cost',
      label: 'Est / Actual Cost',
      align: 'right',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          ₹{Number(r.actual_cost || r.estimated_cost).toLocaleString()}
        </span>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.approval_status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        permission.edit && r.approval_status !== 'Completed' ? (
          <div className="flex gap-1.5">
            {r.approval_status === 'Pending' && (
              <button type="button" onClick={() => updateStatus(r, 'In Progress')} className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50">
                Start
              </button>
            )}
            <button
              type="button"
              onClick={() => updateStatus(r, 'Completed')}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-3 w-3" />
              Complete
            </button>
          </div>
        ) : (
          <span className="font-mono text-xs text-slate-500">{r.actual_completion || r.expected_completion}</span>
        ),
    },
  ];

  const histCols: TableColumn<any>[] = [
    { key: 'id', label: 'Record ID', render: (r) => <span className="font-mono text-xs">{r.record_id}</span> },
    { key: 'veh', label: 'Vehicle', render: (r) => <span className="font-mono text-xs font-semibold">{r.registration_number}</span> },
    { key: 'type', label: 'Service Type', render: (r) => <span className="text-xs">{r.service_type}</span> },
    { key: 'date', label: 'Service Date', render: (r) => <span className="font-mono text-xs">{r.service_date}</span> },
    { key: 'next', label: 'Next Service Due', render: (r) => <span className="font-mono text-xs">{r.next_service_date} ({Number(r.next_service_odometer).toLocaleString()} km)</span> },
    { key: 'cost', label: 'Cost', align: 'right', render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.cost).toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maintenance & Workshop Management"
        subtitle="Preventive servicing schedules, critical fault repairs, workshop job tracking, and fleet downtime control."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Log Maintenance / Repair
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Vehicles Under Maintenance" value={stats.inWorkshop} icon={Wrench} tone={stats.inWorkshop > 0 ? 'amber' : 'green'} />
        <KpiCard label="Pending / Active Repairs" value={stats.pending} icon={Wrench} tone="amber" />
        <KpiCard label="Completed Services" value={stats.completed} icon={CheckCircle2} tone="green" />
        <KpiCard label="Maintenance Expenditure" value={`₹${stats.spend.toLocaleString()}`} icon={Wrench} tone="blue" />
      </div>

      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button type="button" onClick={() => setTab('requests')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'requests' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Maintenance & Repair Jobs ({data.requests.length})
        </button>
        <button type="button" onClick={() => setTab('history')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'history' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Preventive Service History ({data.records.length})
        </button>
      </div>

      {tab === 'requests' ? (
        <DataTable data={data.requests} columns={reqCols} loading={loading} searchPlaceholder="Search vehicle, fault, workshop..." searchKeys={(r) => `${r.request_id} ${r.registration_number} ${r.service_category} ${r.reported_fault}`} />
      ) : (
        <DataTable data={data.records} columns={histCols} loading={loading} searchPlaceholder="Search service history..." searchKeys={(r) => `${r.record_id} ${r.registration_number} ${r.service_type}`} />
      )}

      <Modal open={modalOpen} title="Create Maintenance / Repair Request" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 text-xs">
          <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number} · {v.vehicle_name}</option>
            ))}
          </select>
          <select value={form.request_type} onChange={(e) => setForm({ ...form, request_type: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Preventive</option>
            <option>Repair</option>
          </select>
          <select value={form.service_category} onChange={(e) => setForm({ ...form, service_category: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Scheduled Servicing</option>
            <option>Oil Change</option>
            <option>Tyre Replacement</option>
            <option>Battery Replacement</option>
            <option>Brake Inspection</option>
            <option>Engine Inspection</option>
            <option>Periodic Vehicle Inspection</option>
          </select>
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
            <option>Critical</option>
          </select>
          <input type="text" required placeholder="Reported Fault / Service Scope *" value={form.reported_fault} onChange={(e) => setForm({ ...form, reported_fault: e.target.value })} className="col-span-2 rounded border border-slate-200 px-3 py-2" />
          <input type="text" placeholder="Assigned Workshop / Mechanic" value={form.workshop_name} onChange={(e) => setForm({ ...form, workshop_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <input type="number" placeholder="Estimated Cost (₹)" value={form.estimated_cost} onChange={(e) => setForm({ ...form, estimated_cost: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
