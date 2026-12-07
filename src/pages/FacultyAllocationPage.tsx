import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { AuthUser, ModulePermission, UserRole } from '../shared/types.ts';

export function FacultyAllocationPage({ user, permission }: { user: AuthUser; permission: ModulePermission }) {
  const isFaculty = user.role === UserRole.FACULTY;
  const [allocations, setAllocations] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    faculty_id: isFaculty ? user.linkedEntityId || '' : '29549659',
    faculty_name: isFaculty ? user.fullName : '',
    department: user.department || '',
    designation: 'Faculty',
    contact: '',
    route_id: 'RTE-05',
    pickup_stop_id: 'STP-501',
    vehicle_id: 'VEH-005',
    seat_number: 'F-03',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [allocs, rts] = await Promise.all([
        apiFetch<any[]>('/api/faculty-allocations'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setAllocations(allocs);
      setRoutes(rts);
      if (permission.create && !isFaculty) {
        const vehs = await apiFetch<any[]>('/api/vehicles').catch(() => []);
        setVehicles(vehs);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [permission.create, isFaculty]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lookupFms = async () => {
    if (!form.faculty_id.trim()) return;
    try {
      const res = await apiFetch<{ source: string; record: any }>(`/api/erp/faculty/${encodeURIComponent(form.faculty_id.trim())}`);
      setForm((f) => ({
        ...f,
        faculty_id: res.record.faculty_id,
        faculty_name: res.record.faculty_name,
        department: res.record.department,
        designation: res.record.designation,
        contact: res.record.contact,
      }));
      setFeedback({ type: 'success', message: `Fetched faculty profile (${res.source})` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isFaculty) {
        await apiFetch('/api/applications', {
          method: 'POST',
          body: JSON.stringify({
            applicant_type: 'Faculty',
            erp_person_id: form.faculty_id,
            applicant_name: form.faculty_name,
            department: form.department,
            contact: form.contact,
            preferred_route_id: form.route_id,
            preferred_pickup_stop_id: form.pickup_stop_id,
            fee_amount: 8700,
          }),
        });
        setFeedback({ type: 'success', message: 'Faculty transport application submitted.' });
      } else {
        await apiFetch('/api/faculty-allocations', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setFeedback({ type: 'success', message: `Allocated faculty pass for ${form.faculty_name}` });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    try {
      await apiFetch(`/api/faculty-allocations/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setFeedback({ type: 'success', message: `Faculty allocation updated to ${status}` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const cols: TableColumn<any>[] = [
    {
      key: 'faculty',
      label: 'Faculty (FMS Ref)',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">{r.faculty_name}</div>
          <div className="font-mono text-[11px] text-slate-500">ID {r.faculty_id} · {r.designation}</div>
        </div>
      ),
    },
    { key: 'dept', label: 'Department', render: (r) => <span className="text-xs text-slate-700">{r.department}</span> },
    {
      key: 'route',
      label: 'Assigned Route & Vehicle',
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{r.route_number} · {r.route_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.registration_number} · Seat {r.seat_number || 'Open'}</div>
        </div>
      ),
    },
    { key: 'stop', label: 'Pickup Stop', render: (r) => <span className="text-xs text-slate-600">{r.pickup_stop_name || r.pickup_stop_id}</span> },
    { key: 'period', label: 'Period', render: (r) => <span className="font-mono text-xs text-slate-600">{r.start_date} – {r.end_date}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Manage',
      render: (r) =>
        permission.edit ? (
          <select
            value={r.status}
            onChange={(e) => handleStatusChange(r.allocation_id, e.target.value)}
            className="rounded border border-slate-200 px-2 py-1 text-xs"
          >
            <option>Active</option>
            <option>Suspended</option>
            <option>Cancelled</option>
          </select>
        ) : (
          <span className="text-xs text-slate-500">{r.contact}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Faculty Transport Allocation"
        subtitle="Integrated with University Faculty Management System (FMS) including Faculty ID 29549659 lookup."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              {isFaculty ? 'Apply for Faculty Shuttle' : 'Allocate Faculty Pass'}
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={allocations}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search faculty ID, name, department..."
        searchKeys={(r) => `${r.faculty_id} ${r.faculty_name} ${r.department} ${r.route_number}`}
      />

      <Modal open={modalOpen} title={isFaculty ? 'Apply for Faculty Transport' : 'Allocate Faculty Transport Pass'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="flex gap-2">
            <input
              type="text"
              required
              placeholder="Faculty ID (e.g. 29549659 or FAC-1088)"
              value={form.faculty_id}
              onChange={(e) => setForm({ ...form, faculty_id: e.target.value })}
              className="flex-1 rounded border border-slate-200 px-3 py-2 font-mono"
            />
            <button type="button" onClick={lookupFms} className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-2 text-white">
              <Search className="h-3.5 w-3.5" />
              Fetch FMS
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="text" required placeholder="Faculty Name *" value={form.faculty_name} onChange={(e) => setForm({ ...form, faculty_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <input type="text" placeholder="Department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <input type="text" placeholder="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <select value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
              {routes.map((r) => (
                <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
              ))}
            </select>
            {!isFaculty && (
              <>
                <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
                  {vehicles.map((v) => (
                    <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number}</option>
                  ))}
                </select>
                <input type="text" placeholder="Seat No." value={form.seat_number} onChange={(e) => setForm({ ...form, seat_number: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
              </>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Submit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
