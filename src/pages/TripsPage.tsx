import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Play, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

const TRIP_STATUSES = ['Scheduled', 'Started', 'In Progress', 'Completed', 'Delayed', 'Cancelled', 'Breakdown'] as const;

export function TripsPage({ permission }: { permission: ModulePermission }) {
  const [trips, setTrips] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    trip_date: '2026-12-07',
    route_id: 'RTE-01',
    vehicle_id: 'VEH-001',
    driver_id: 'DRV-001',
    scheduled_departure: '17:00',
    scheduled_arrival: '17:55',
    passenger_count: 42,
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tr, rts] = await Promise.all([
        apiFetch<any[]>('/api/trips'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setTrips(tr);
      setRoutes(rts);
      if (permission.create) {
        const [vehs, drvs] = await Promise.all([
          apiFetch<any[]>('/api/vehicles').catch(() => []),
          apiFetch<{ drivers: any[] }>('/api/drivers').catch(() => ({ drivers: [] })),
        ]);
        setVehicles(vehs);
        setDrivers(drvs.drivers || []);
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
      await apiFetch('/api/trips', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({ type: 'success', message: 'Daily trip scheduled.' });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleStatusChange = async (trip: any, status: string) => {
    try {
      await apiFetch(`/api/trips/${trip.trip_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback({ type: 'success', message: `Trip ${trip.trip_id} status updated to ${status}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return trips;
    return trips.filter((t) => t.status === statusFilter);
  }, [trips, statusFilter]);

  const cols: TableColumn<any>[] = [
    {
      key: 'id',
      label: 'Trip ID & Date',
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900">{r.trip_id}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.trip_date}</div>
        </div>
      ),
    },
    {
      key: 'route',
      label: 'Route & Vehicle',
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-slate-900">{r.route_number} · {r.route_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.registration_number} · Driver: {r.driver_name}</div>
        </div>
      ),
    },
    {
      key: 'timing',
      label: 'Scheduled / Actual',
      render: (r) => (
        <div className="font-mono text-xs tabular-nums">
          <div>Plan: {r.scheduled_departure} → {r.scheduled_arrival}</div>
          <div className="text-slate-500">Act: {r.actual_departure || '—'} → {r.actual_arrival || '—'}</div>
        </div>
      ),
    },
    { key: 'pax', label: 'Passengers', align: 'right', render: (r) => <span className="font-mono text-xs font-semibold">{r.passenger_count}</span> },
    {
      key: 'remarks',
      label: 'Delay / Remarks',
      render: (r) => (
        <div className="text-xs text-slate-600 max-w-[200px] truncate">
          {r.delay_reason || r.remarks || '—'}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Trip Status',
      render: (r) =>
        permission.edit ? (
          <select
            value={r.status}
            onChange={(e) => handleStatusChange(r, e.target.value)}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium"
          >
            {TRIP_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        ) : (
          <StatusText status={r.status} />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Trip Operations"
        subtitle="Schedule, dispatch, monitor departures/arrivals, and handle trip delays or breakdowns."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Schedule Trip
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={filtered}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search trip ID, route, vehicle, driver..."
        searchKeys={(r) => `${r.trip_id} ${r.route_number} ${r.registration_number} ${r.driver_name}`}
        filterSlot={
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
            <option value="ALL">All Statuses</option>
            {TRIP_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        }
      />

      <Modal open={modalOpen} title="Schedule Daily Trip" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="grid grid-cols-2 gap-3 text-xs">
          <input type="date" required value={form.trip_date} onChange={(e) => setForm({ ...form, trip_date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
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
          <select value={form.driver_id} onChange={(e) => setForm({ ...form, driver_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {drivers.map((d) => (
              <option key={d.driver_id} value={d.driver_id}>{d.full_name}</option>
            ))}
          </select>
          <div>
            <label className="text-[11px] text-slate-500">Scheduled Departure</label>
            <input type="time" required value={form.scheduled_departure} onChange={(e) => setForm({ ...form, scheduled_departure: e.target.value })} className="mt-0.5 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
          </div>
          <div>
            <label className="text-[11px] text-slate-500">Scheduled Arrival</label>
            <input type="time" required value={form.scheduled_arrival} onChange={(e) => setForm({ ...form, scheduled_arrival: e.target.value })} className="mt-0.5 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
          </div>
          <input type="number" placeholder="Expected Passenger Count" value={form.passenger_count} onChange={(e) => setForm({ ...form, passenger_count: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1 rounded bg-[#0F2140] px-4 py-2 font-medium text-white">
              <Play className="h-3.5 w-3.5" />
              Create Trip
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
