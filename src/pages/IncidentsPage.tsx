import React, { useCallback, useEffect, useState } from 'react';
import { AlertOctagon, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function IncidentsPage({ permission }: { permission: ModulePermission }) {
  const [incidents, setIncidents] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [inspectRow, setInspectRow] = useState<any | null>(null);

  const [form, setForm] = useState({
    category: 'Breakdown',
    vehicle_id: 'VEH-001',
    route_id: 'RTE-01',
    location: '',
    severity: 'Medium',
    description: '',
    action_taken: '',
  });

  const [updateForm, setUpdateForm] = useState({
    investigation_status: 'Under Investigation',
    action_taken: '',
    escalated_to: '',
    resolution_notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [inc, rts] = await Promise.all([
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setIncidents(inc);
      setRoutes(rts);
      if (permission.create) {
        const vehs = await apiFetch<any[]>('/api/vehicles').catch(() => []);
        setVehicles(vehs);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [permission.create]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/incidents', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({ type: 'success', message: 'Incident logged and emergency escalation alerts dispatched.' });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectRow) return;
    try {
      await apiFetch(`/api/incidents/${inspectRow.incident_id}`, {
        method: 'PATCH',
        body: JSON.stringify(updateForm),
      });
      setFeedback({ type: 'success', message: `Incident ${inspectRow.incident_id} updated.` });
      setInspectRow(null);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const cols: TableColumn<any>[] = [
    { key: 'id', label: 'Incident ID', render: (r) => <span className="font-mono text-xs font-semibold">{r.incident_id}</span> },
    {
      key: 'cat',
      label: 'Category & Time',
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900">{r.category}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.incident_datetime}</div>
        </div>
      ),
    },
    {
      key: 'loc',
      label: 'Vehicle / Route / Location',
      render: (r) => (
        <div className="text-xs">
          <div className="text-slate-800">{r.location}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.registration_number || r.vehicle_id || 'N/A'} · {r.route_number || r.route_id || 'N/A'}</div>
        </div>
      ),
    },
    { key: 'sev', label: 'Severity', render: (r) => <StatusText status={r.severity} /> },
    { key: 'status', label: 'Investigation', render: (r) => <StatusText status={r.investigation_status} /> },
    {
      key: 'actions',
      label: 'Manage',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setInspectRow(r);
            setUpdateForm({
              investigation_status: r.investigation_status,
              action_taken: r.action_taken || '',
              escalated_to: r.escalated_to || '',
              resolution_notes: r.resolution_notes || '',
            });
          }}
          className="text-xs font-medium text-blue-700 hover:underline"
        >
          {permission.edit ? 'Investigate / Resolve' : 'View'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incident & Emergency Management"
        subtitle="Log breakdowns, accidents, safety concerns, and route disruptions with automated escalation notifications."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
            >
              <AlertOctagon className="h-4 w-4" />
              Report Incident / Emergency
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={incidents}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search incident ID, location, category..."
        searchKeys={(r) => `${r.incident_id} ${r.category} ${r.location} ${r.severity}`}
      />

      <Modal open={modalOpen} title="Report Transport Incident or Emergency" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleReport} className="grid grid-cols-2 gap-3 text-xs">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Breakdown</option>
            <option>Accident</option>
            <option>Safety Concern</option>
            <option>Route Disruption</option>
            <option>Medical</option>
            <option>Other</option>
          </select>
          <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
            <option>Critical</option>
          </select>
          <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option value="">No specific vehicle</option>
            {vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number}</option>
            ))}
          </select>
          <select value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option value="">No specific route</option>
            {routes.map((r) => (
              <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
            ))}
          </select>
          <input type="text" required placeholder="Exact Location / Landmark *" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="col-span-2 rounded border border-slate-200 px-3 py-2" />
          <textarea rows={3} required placeholder="Detailed incident description *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="col-span-2 rounded border border-slate-200 px-3 py-2" />
          <input type="text" placeholder="Immediate action taken" value={form.action_taken} onChange={(e) => setForm({ ...form, action_taken: e.target.value })} className="col-span-2 rounded border border-slate-200 px-3 py-2" />
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1 rounded bg-rose-700 px-4 py-2 font-medium text-white">
              <Plus className="h-3.5 w-3.5" />
              Submit Incident
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(inspectRow)} title={`Incident ${inspectRow?.incident_id}`} subtitle={inspectRow?.location} onClose={() => setInspectRow(null)}>
        {inspectRow && (
          <form onSubmit={handleUpdate} className="space-y-3 text-xs">
            <div className="rounded bg-slate-50 p-3 border border-slate-200">
              <div className="font-semibold text-slate-900">{inspectRow.category} ({inspectRow.severity})</div>
              <p className="mt-1 text-slate-700">{inspectRow.description}</p>
            </div>
            {permission.edit && (
              <>
                <select value={updateForm.investigation_status} onChange={(e) => setUpdateForm({ ...updateForm, investigation_status: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2">
                  <option>Reported</option>
                  <option>Under Investigation</option>
                  <option>Escalated</option>
                  <option>Resolved</option>
                  <option>Closed</option>
                </select>
                <input type="text" placeholder="Escalated To" value={updateForm.escalated_to} onChange={(e) => setUpdateForm({ ...updateForm, escalated_to: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
                <textarea rows={2} placeholder="Action Taken" value={updateForm.action_taken} onChange={(e) => setUpdateForm({ ...updateForm, action_taken: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
                <textarea rows={2} placeholder="Resolution Notes" value={updateForm.resolution_notes} onChange={(e) => setUpdateForm({ ...updateForm, resolution_notes: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setInspectRow(null)} className="rounded border border-slate-200 px-4 py-2">Close</button>
                  <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Update Investigation</button>
                </div>
              </>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}
