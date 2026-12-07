import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

const CATEGORIES = [
  'Bus delay complaints',
  'Route change requests',
  'Stop change requests',
  'Driver complaints',
  'Vehicle cleanliness complaints',
  'Transport service complaints',
  'Maintenance complaints',
  'Other transport requests',
];

const STATUSES = ['Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Rejected', 'Closed'];

export function ComplaintsPage({ permission }: { permission: ModulePermission }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editRow, setEditRow] = useState<any | null>(null);

  const [form, setForm] = useState({
    category: CATEGORIES[0],
    priority: 'Medium',
    description: '',
  });

  const [triageForm, setTriageForm] = useState({
    assigned_staff: 'Rohan Sharma',
    status: 'Under Review',
    response: '',
    resolution: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/api/complaints');
      setRows(data);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/complaints', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({ type: 'success', message: 'Complaint / request submitted.' });
      setCreateOpen(false);
      setForm({ category: CATEGORIES[0], priority: 'Medium', description: '' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRow) return;
    try {
      await apiFetch(`/api/complaints/${editRow.complaint_id}`, {
        method: 'PATCH',
        body: JSON.stringify(triageForm),
      });
      setFeedback({ type: 'success', message: `Updated ${editRow.complaint_id}.` });
      setEditRow(null);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const cols: TableColumn<any>[] = [
    { key: 'id', label: 'Ticket ID', render: (r) => <span className="font-mono text-xs font-semibold">{r.complaint_id}</span> },
    {
      key: 'cat',
      label: 'Category & Description',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">{r.category}</div>
          <div className="text-xs text-slate-600 max-w-xs truncate">{r.description}</div>
        </div>
      ),
    },
    {
      key: 'sub',
      label: 'Submitted By',
      render: (r) => (
        <div className="text-xs">
          <div className="text-slate-900">{r.submitted_by_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.submitted_by_role} · {r.submission_date}</div>
        </div>
      ),
    },
    { key: 'prio', label: 'Priority', render: (r) => <StatusText status={r.priority} /> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Response / Action',
      render: (r) =>
        permission.edit ? (
          <button
            type="button"
            onClick={() => {
              setEditRow(r);
              setTriageForm({
                assigned_staff: r.assigned_staff || 'Rohan Sharma',
                status: r.status,
                response: r.response || '',
                resolution: r.resolution || '',
              });
            }}
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Respond / Triage
          </button>
        ) : (
          <span className="text-xs text-slate-500 max-w-[180px] truncate block">{r.response || 'Pending review'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaints & Transport Requests"
        subtitle="Submit and track delay complaints, stop/route change requests, cleanliness issues, and service feedback."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Submit Complaint / Request
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={rows}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search ticket ID, category, submitter..."
        searchKeys={(r) => `${r.complaint_id} ${r.category} ${r.submitted_by_name} ${r.status}`}
      />

      <Modal open={createOpen} title="Submit Complaint or Service Request" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2">
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2">
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
            <option>Urgent</option>
          </select>
          <textarea rows={4} required placeholder="Describe the issue or request clearly *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Submit Ticket</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editRow)} title={`Triage Ticket · ${editRow?.complaint_id}`} onClose={() => setEditRow(null)}>
        {editRow && (
          <form onSubmit={handleTriage} className="space-y-3 text-xs">
            <div className="rounded bg-slate-50 border border-slate-200 p-3 text-slate-700">{editRow.description}</div>
            <div className="grid grid-cols-2 gap-3">
              <input type="text" placeholder="Assigned Staff" value={triageForm.assigned_staff} onChange={(e) => setTriageForm({ ...triageForm, assigned_staff: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
              <select value={triageForm.status} onChange={(e) => setTriageForm({ ...triageForm, status: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <textarea rows={2} placeholder="Official Response" value={triageForm.response} onChange={(e) => setTriageForm({ ...triageForm, response: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
            <textarea rows={2} placeholder="Resolution Summary" value={triageForm.resolution} onChange={(e) => setTriageForm({ ...triageForm, resolution: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditRow(null)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
              <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Save Update</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
