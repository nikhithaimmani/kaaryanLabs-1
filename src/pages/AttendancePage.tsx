import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, QrCode } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function AttendancePage({ permission }: { permission: ModulePermission }) {
  const [records, setRecords] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [routeFilter, setRouteFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    date: '2026-12-07',
    route_id: 'RTE-01',
    vehicle_id: 'VEH-001',
    person_type: 'Student',
    person_id: '',
    person_name: '',
    boarding_status: 'Boarded',
    method: 'Manual',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [att, rts] = await Promise.all([
        apiFetch<any[]>('/api/attendance'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setRecords(att);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/attendance', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({
        type: 'success',
        message: `Boarding recorded for ${form.person_name}. Drop-off remains separate until confirmed.`,
      });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const markDropoff = async (r: any) => {
    try {
      const now = new Date().toTimeString().slice(0, 5);
      await apiFetch(`/api/attendance/${r.record_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ dropoff_status: 'Dropped Off', dropoff_time: now }),
      });
      setFeedback({ type: 'success', message: `Drop-off confirmed for ${r.person_name} at ${now}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleCorrection = async (r: any, correction_status: string) => {
    try {
      await apiFetch(`/api/attendance/${r.record_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          correction_status,
          boarding_status: correction_status === 'Approved' ? 'Boarded' : r.boarding_status,
        }),
      });
      setFeedback({ type: 'success', message: `Correction ${correction_status.toLowerCase()} for ${r.person_name}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (routeFilter !== 'ALL' && r.route_id !== routeFilter) return false;
      if (dateFilter && r.date !== dateFilter) return false;
      return true;
    });
  }, [records, routeFilter, dateFilter]);

  const cols: TableColumn<any>[] = [
    { key: 'date', label: 'Date', sortable: true, sortValue: (r) => r.date, render: (r) => <span className="font-mono text-xs">{r.date}</span> },
    {
      key: 'person',
      label: 'Passenger / Staff',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">{r.person_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.person_id} · {r.person_type}</div>
        </div>
      ),
    },
    {
      key: 'route',
      label: 'Route & Vehicle',
      render: (r) => (
        <div className="text-xs">
          <div>{r.route_number || r.route_id}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.registration_number || r.vehicle_id} · {r.method}</div>
        </div>
      ),
    },
    {
      key: 'boarding',
      label: 'Boarding Record',
      render: (r) => (
        <div>
          <StatusText status={r.boarding_status} />
          {r.boarding_time && <div className="font-mono text-[11px] text-slate-500">{r.boarding_time}</div>}
        </div>
      ),
    },
    {
      key: 'dropoff',
      label: 'Drop-off Record',
      render: (r) => (
        <div>
          <StatusText status={r.dropoff_status} />
          {r.dropoff_time && <div className="font-mono text-[11px] text-slate-500">{r.dropoff_time}</div>}
        </div>
      ),
    },
    {
      key: 'correction',
      label: 'Correction',
      render: (r) => (
        <div className="text-xs">
          <span className="text-slate-600">{r.correction_status}</span>
          {r.correction_note && <div className="text-[11px] text-slate-500 max-w-[180px] truncate">{r.correction_note}</div>}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        permission.edit ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.boarding_status !== 'Absent' && r.dropoff_status !== 'Dropped Off' && (
              <button
                type="button"
                onClick={() => markDropoff(r)}
                className="inline-flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3 w-3" />
                Confirm Drop-off
              </button>
            )}
            {r.correction_status === 'Requested' && (
              <button
                type="button"
                onClick={() => handleCorrection(r, 'Approved')}
                className="rounded border border-emerald-300 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
              >
                Approve Correction
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-500">{r.recorded_by}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transport Attendance"
        subtitle="Independent boarding and drop-off verification across Manual, QR, and RFID check-ins."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Record Boarding / Check-in
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
        <QrCode className="h-4 w-4 text-blue-700 shrink-0" />
        <span>
          Compliance Policy: Boarding check-ins never automatically mark passengers as Dropped Off. Drop-off confirmation must be recorded separately upon arrival.
        </span>
      </div>

      <DataTable
        data={filtered}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search passenger name, ID, vehicle..."
        searchKeys={(r) => `${r.person_id} ${r.person_name} ${r.route_id} ${r.vehicle_id}`}
        filterSlot={
          <>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
            />
            <select
              value={routeFilter}
              onChange={(e) => setRouteFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">All Routes</option>
              {routes.map((r) => (
                <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
              ))}
            </select>
          </>
        }
      />

      <Modal open={modalOpen} title="Record Boarding Attendance" subtitle="Supports Manual, QR Scan, and RFID Reader tagging." onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="grid grid-cols-2 gap-3 text-xs">
          <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Manual</option>
            <option>QR</option>
            <option>RFID</option>
          </select>
          <select value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {routes.map((r) => (
              <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
            ))}
          </select>
          <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number}</option>
            ))}
          </select>
          <select value={form.person_type} onChange={(e) => setForm({ ...form, person_type: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Student</option>
            <option>Faculty</option>
            <option>Driver</option>
            <option>Conductor</option>
          </select>
          <select value={form.boarding_status} onChange={(e) => setForm({ ...form, boarding_status: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Boarded</option>
            <option>Late</option>
            <option>Absent</option>
          </select>
          <input type="text" required placeholder="ERP ID (e.g. STU-2024-0101) *" value={form.person_id} onChange={(e) => setForm({ ...form, person_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" required placeholder="Full Name *" value={form.person_name} onChange={(e) => setForm({ ...form, person_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Save Boarding Record</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
