import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, MapPin, Plus, Route as RouteIcon, Trash2, UserPlus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function RoutesPage({ permission }: { permission: ModulePermission }) {
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [selectedRoute, setSelectedRoute] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [routeForm, setRouteForm] = useState({
    route_number: '',
    route_name: '',
    starting_point: '',
    destination: '',
    total_distance_km: 18,
    estimated_duration_min: 45,
    operating_days: 'Mon-Fri',
    campus: 'Main Academic Campus',
    status: 'Active',
    description: '',
  });

  const [stopForm, setStopForm] = useState({
    stop_name: '',
    address: '',
    landmark: '',
    latitude: '',
    longitude: '',
    pickup_time: '07:30',
    dropoff_time: '17:30',
    distance_from_prev_km: 3.5,
  });

  const [schedForm, setSchedForm] = useState({
    trip_type: 'Morning',
    departure_time: '07:15',
    arrival_time: '08:05',
  });

  const [assignForm, setAssignForm] = useState({
    vehicle_id: '',
    driver_id: '',
    conductor_id: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const rData = await apiFetch<any[]>('/api/routes');
      setRoutes(rData);
      if (selectedRoute) {
        const refreshed = rData.find((x) => x.route_id === selectedRoute.route_id);
        if (refreshed) setSelectedRoute(refreshed);
      } else if (rData.length > 0) {
        setSelectedRoute(rData[0]);
      }
      if (permission.edit) {
        const [vData, dData] = await Promise.all([
          apiFetch<any[]>('/api/vehicles').catch(() => []),
          apiFetch<{ drivers: any[]; staff: any[] }>('/api/drivers').catch(() => ({ drivers: [], staff: [] })),
        ]);
        setVehicles(vData);
        setDrivers(dData.drivers || []);
        setStaff((dData.staff || []).filter((s) => s.role_type === 'Conductor'));
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [permission.edit, selectedRoute?.route_id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/routes', { method: 'POST', body: JSON.stringify(routeForm) });
      setFeedback({ type: 'success', message: `Created route ${routeForm.route_number}` });
      setCreateOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleToggleRouteStatus = async (r: any) => {
    const next = r.status === 'Active' ? 'Suspended' : 'Active';
    try {
      await apiFetch(`/api/routes/${r.route_id}`, { method: 'PUT', body: JSON.stringify({ status: next }) });
      setFeedback({ type: 'success', message: `Route ${r.route_number} marked ${next}` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAddStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    try {
      await apiFetch(`/api/routes/${selectedRoute.route_id}/stops`, {
        method: 'POST',
        body: JSON.stringify(stopForm),
      });
      setStopForm({ ...stopForm, stop_name: '', address: '', landmark: '' });
      setFeedback({ type: 'success', message: 'Stop added to route corridor.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleReorderStop = async (index: number, direction: -1 | 1) => {
    if (!selectedRoute?.stops) return;
    const list = [...selectedRoute.stops];
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    try {
      await apiFetch(`/api/routes/${selectedRoute.route_id}/stops/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ stopIds: list.map((s) => s.stop_id) }),
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleDeleteStop = async (stopId: string) => {
    if (!selectedRoute) return;
    try {
      await apiFetch(`/api/routes/${selectedRoute.route_id}/stops/${stopId}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: 'Stop removed.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    try {
      await apiFetch(`/api/routes/${selectedRoute.route_id}/schedules`, {
        method: 'POST',
        body: JSON.stringify(schedForm),
      });
      setFeedback({ type: 'success', message: 'Schedule slot added.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAssignRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    try {
      await apiFetch(`/api/routes/${selectedRoute.route_id}/assign`, {
        method: 'POST',
        body: JSON.stringify(assignForm),
      });
      setFeedback({ type: 'success', message: `Assigned vehicle and driver to ${selectedRoute.route_number}` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const columns: TableColumn<any>[] = [
    {
      key: 'route_number',
      label: 'Route',
      sortable: true,
      sortValue: (r) => r.route_number,
      render: (r) => (
        <button type="button" onClick={() => setSelectedRoute(r)} className="text-left hover:underline">
          <div className="font-mono text-xs font-semibold text-blue-700">{r.route_number}</div>
          <div className="text-xs font-medium text-slate-900">{r.route_name}</div>
        </button>
      ),
    },
    {
      key: 'corridor',
      label: 'Corridor',
      render: (r) => (
        <div className="text-xs text-slate-700">
          {r.starting_point} → {r.destination}
          <div className="text-[11px] text-slate-500">{r.total_distance_km} km · {r.estimated_duration_min} min · {r.operating_days}</div>
        </div>
      ),
    },
    {
      key: 'crew',
      label: 'Assigned Vehicle & Driver',
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono text-slate-800">{r.assigned_vehicle_reg || 'Unassigned'}</div>
          <div className="text-slate-500">{r.assigned_driver_name || 'No driver'}</div>
        </div>
      ),
    },
    {
      key: 'passengers',
      label: 'Occupancy',
      align: 'right',
      render: (r) => (
        <div className="font-mono text-xs tabular-nums">
          {(r.student_count || 0) + (r.faculty_count || 0)} / {r.seating_capacity || 0}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusText status={r.status} />,
    },
    {
      key: 'actions',
      label: 'Manage',
      render: (r) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedRoute(r)}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            Inspect
          </button>
          {permission.edit && (
            <button
              type="button"
              onClick={() => handleToggleRouteStatus(r)}
              className="text-xs text-slate-600 hover:underline whitespace-nowrap"
            >
              {r.status === 'Active' ? 'Suspend' : 'Activate'}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Route & Corridor Management"
        subtitle="Configure university transit routes, sequenced stops, trip schedules, and conflict-free vehicle/driver assignments."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Create Route
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={routes}
        columns={columns}
        loading={loading}
        pageSize={5}
        searchPlaceholder="Search route number, name, campus, stop..."
        searchKeys={(r) => `${r.route_number} ${r.route_name} ${r.starting_point} ${r.destination} ${r.campus}`}
      />

      {selectedRoute && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Stop Sequencer & Corridor Map */}
          <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {selectedRoute.route_number} · {selectedRoute.route_name} Stops
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedRoute.campus} · {selectedRoute.stops?.length || 0} sequenced stops
                </p>
              </div>
              <RouteIcon className="h-5 w-5 text-blue-700" />
            </div>

            {/* Clean Visual Corridor Schematic */}
            <div className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center gap-2 min-w-max">
                {(selectedRoute.stops || []).map((st: any, idx: number) => (
                  <React.Fragment key={st.stop_id}>
                    <div className="flex flex-col items-start rounded border border-slate-200 bg-white px-3 py-2 text-xs min-w-[140px]">
                      <span className="font-mono text-[10px] text-blue-700">Stop {st.stop_sequence} · {st.pickup_time}</span>
                      <span className="font-semibold text-slate-900 truncate max-w-[150px]">{st.stop_name}</span>
                      <span className="text-[11px] text-slate-500 truncate max-w-[150px]">{st.landmark || st.address}</span>
                    </div>
                    {idx < selectedRoute.stops.length - 1 && <div className="h-0.5 w-6 bg-blue-300 shrink-0" />}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {(selectedRoute.stops || []).map((st: any, idx: number) => (
                <div key={st.stop_id} className="flex items-center justify-between gap-3 p-3 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded bg-slate-100 font-mono font-semibold text-slate-700">
                      {st.stop_sequence}
                    </span>
                    <div>
                      <div className="font-semibold text-slate-900">{st.stop_name}</div>
                      <div className="text-slate-500">
                        {st.address} {st.landmark ? `· ${st.landmark}` : ''} · Pickup {st.pickup_time} / Drop {st.dropoff_time}
                      </div>
                    </div>
                  </div>
                  {permission.edit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => handleReorderStop(idx, -1)} className="rounded p-1 hover:bg-slate-100" title="Move up">
                        <ArrowUp className="h-3.5 w-3.5 text-slate-600" />
                      </button>
                      <button type="button" onClick={() => handleReorderStop(idx, 1)} className="rounded p-1 hover:bg-slate-100" title="Move down">
                        <ArrowDown className="h-3.5 w-3.5 text-slate-600" />
                      </button>
                      <button type="button" onClick={() => handleDeleteStop(st.stop_id)} className="rounded p-1 hover:bg-rose-50" title="Remove stop">
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {permission.edit && (
              <form onSubmit={handleAddStop} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                <input
                  type="text"
                  required
                  placeholder="Stop Name *"
                  value={stopForm.stop_name}
                  onChange={(e) => setStopForm({ ...stopForm, stop_name: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  required
                  placeholder="Address *"
                  value={stopForm.address}
                  onChange={(e) => setStopForm({ ...stopForm, address: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Landmark"
                  value={stopForm.landmark}
                  onChange={(e) => setStopForm({ ...stopForm, landmark: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                />
                <input
                  type="time"
                  required
                  value={stopForm.pickup_time}
                  onChange={(e) => setStopForm({ ...stopForm, pickup_time: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                />
                <input
                  type="time"
                  required
                  value={stopForm.dropoff_time}
                  onChange={(e) => setStopForm({ ...stopForm, dropoff_time: e.target.value })}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                />
                <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800">
                  <MapPin className="h-3.5 w-3.5" />
                  Add Stop
                </button>
              </form>
            )}
          </div>

          {/* Schedules & Vehicle/Driver Assignment */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-700" />
                  Route Schedules
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(selectedRoute.schedules || []).map((sc: any) => (
                  <div key={sc.schedule_id} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-semibold text-slate-900">{sc.trip_type}</span>
                      <span className="ml-2 font-mono text-slate-600">{sc.departure_time} → {sc.arrival_time}</span>
                    </div>
                    <StatusText status={sc.status} />
                  </div>
                ))}
              </div>
              {permission.edit && (
                <form onSubmit={handleAddSchedule} className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                  <select
                    value={schedForm.trip_type}
                    onChange={(e) => setSchedForm({ ...schedForm, trip_type: e.target.value })}
                    className="rounded border border-slate-200 px-2 py-1.5"
                  >
                    <option>Morning</option>
                    <option>Afternoon</option>
                    <option>Evening</option>
                    <option>Weekend</option>
                    <option>Holiday</option>
                  </select>
                  <input
                    type="time"
                    value={schedForm.departure_time}
                    onChange={(e) => setSchedForm({ ...schedForm, departure_time: e.target.value })}
                    className="rounded border border-slate-200 px-2 py-1.5 font-mono"
                  />
                  <div className="flex gap-1">
                    <input
                      type="time"
                      value={schedForm.arrival_time}
                      onChange={(e) => setSchedForm({ ...schedForm, arrival_time: e.target.value })}
                      className="w-full rounded border border-slate-200 px-2 py-1.5 font-mono"
                    />
                    <button type="submit" className="rounded bg-[#0F2140] px-2.5 py-1.5 text-white">Add</button>
                  </div>
                </form>
              )}
            </div>

            {permission.edit && (
              <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-blue-700" />
                  Assign Vehicle & Crew
                </h3>
                <p className="text-xs text-slate-500">
                  Prevents double-booking vehicles or drivers already deployed on another active route.
                </p>
                <form onSubmit={handleAssignRoute} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700">Vehicle</label>
                    <select
                      required
                      value={assignForm.vehicle_id}
                      onChange={(e) => setAssignForm({ ...assignForm, vehicle_id: e.target.value })}
                      className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
                    >
                      <option value="">Select vehicle...</option>
                      {vehicles.map((v) => (
                        <option key={v.vehicle_id} value={v.vehicle_id}>
                          {v.registration_number} · {v.vehicle_name} ({v.seating_capacity} seats)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Driver</label>
                    <select
                      required
                      value={assignForm.driver_id}
                      onChange={(e) => setAssignForm({ ...assignForm, driver_id: e.target.value })}
                      className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
                    >
                      <option value="">Select driver...</option>
                      {drivers.map((d) => (
                        <option key={d.driver_id} value={d.driver_id}>
                          {d.full_name} ({d.availability_status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Conductor (Optional)</label>
                    <select
                      value={assignForm.conductor_id}
                      onChange={(e) => setAssignForm({ ...assignForm, conductor_id: e.target.value })}
                      className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
                    >
                      <option value="">None</option>
                      {staff.map((s) => (
                        <option key={s.staff_id} value={s.staff_id}>
                          {s.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="w-full rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800">
                    Confirm Route Assignment
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} title="Create University Transit Route" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateRoute} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Route Number *</label>
            <input
              type="text"
              required
              placeholder="R-106"
              value={routeForm.route_number}
              onChange={(e) => setRouteForm({ ...routeForm, route_number: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Route Name *</label>
            <input
              type="text"
              required
              placeholder="West Tech Corridor"
              value={routeForm.route_name}
              onChange={(e) => setRouteForm({ ...routeForm, route_name: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Starting Point *</label>
            <input
              type="text"
              required
              value={routeForm.starting_point}
              onChange={(e) => setRouteForm({ ...routeForm, starting_point: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Destination *</label>
            <input
              type="text"
              required
              value={routeForm.destination}
              onChange={(e) => setRouteForm({ ...routeForm, destination: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Distance (km)</label>
            <input
              type="number"
              step="0.1"
              value={routeForm.total_distance_km}
              onChange={(e) => setRouteForm({ ...routeForm, total_distance_km: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Estimated Duration (min)</label>
            <input
              type="number"
              value={routeForm.estimated_duration_min}
              onChange={(e) => setRouteForm({ ...routeForm, estimated_duration_min: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Operating Days</label>
            <input
              type="text"
              value={routeForm.operating_days}
              onChange={(e) => setRouteForm({ ...routeForm, operating_days: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Campus</label>
            <select
              value={routeForm.campus}
              onChange={(e) => setRouteForm({ ...routeForm, campus: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            >
              <option>Main Academic Campus</option>
              <option>North Engineering Annex</option>
              <option>Medical & Biotech Campus</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-md border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded-md bg-[#0F2140] px-4 py-2 font-medium text-white">Save Route</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
