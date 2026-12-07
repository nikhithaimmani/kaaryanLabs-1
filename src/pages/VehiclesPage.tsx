import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Eye, FileText, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  ConfirmDialog,
  DataTable,
  FeedbackBanner,
  Modal,
  PageHeader,
  SafeImage,
  StatusText,
  TableColumn,
} from '../components/ui.tsx';
import { ModulePermission, Vehicle, VehicleStatus } from '../shared/types.ts';

const STATUS_OPTIONS: VehicleStatus[] = [
  'Active',
  'Inactive',
  'Available',
  'Assigned',
  'On Route',
  'Under Maintenance',
  'Out of Service',
  'Retired',
];

const DOC_TYPES = [
  'Registration Certificate',
  'Insurance',
  'Fitness Certificate',
  'PUC',
  'Permit',
  'Road Tax',
] as const;

export function VehiclesPage({ permission }: { permission: ModulePermission }) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<any | null>(null);
  const [vehicleHistory, setVehicleHistory] = useState<any | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'documents' | 'history'>('overview');
  const [confirmAction, setConfirmAction] = useState<{ type: 'archive' | 'delete'; vehicle: any } | null>(null);

  const [form, setForm] = useState({
    vehicle_id: '',
    registration_number: '',
    vehicle_name: '',
    manufacturer: '',
    model: '',
    vehicle_type: 'Standard Bus (40-Seater)',
    ownership_type: 'University Owned',
    manufacturing_year: 2024,
    purchase_date: '2024-06-01',
    purchase_cost: 3500000,
    seating_capacity: 40,
    standing_capacity: 8,
    fuel_type: 'Diesel',
    engine_number: '',
    chassis_number: '',
    current_odometer: 0,
    photo_url: '/src/assets/images/university_shuttle_bus_1796648223456.jpg',
    remarks: '',
    status: 'Available' as VehicleStatus,
  });

  const [docForm, setDocForm] = useState({
    doc_type: 'Insurance',
    doc_number: '',
    issue_date: '2026-01-01',
    expiry_date: '2027-01-01',
    file_name: '',
    file_data_url: '',
    verification_status: 'Verified',
    reminder_days: 30,
  });

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>(`/api/vehicles?archived=${showArchived ? '1' : '0'}`);
      setVehicles(data);
      if (selectedVehicle) {
        const updated = data.find((v) => v.vehicle_id === selectedVehicle.vehicle_id);
        if (updated) setSelectedVehicle(updated);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [showArchived, selectedVehicle?.vehicle_id]);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      vehicle_id: '',
      registration_number: '',
      vehicle_name: '',
      manufacturer: '',
      model: '',
      vehicle_type: 'Standard Bus (40-Seater)',
      ownership_type: 'University Owned',
      manufacturing_year: 2024,
      purchase_date: new Date().toISOString().slice(0, 10),
      purchase_cost: 3500000,
      seating_capacity: 40,
      standing_capacity: 8,
      fuel_type: 'Diesel',
      engine_number: '',
      chassis_number: '',
      current_odometer: 0,
      photo_url: '/src/assets/images/university_shuttle_bus_1796648223456.jpg',
      remarks: '',
      status: 'Available',
    });
    setFormOpen(true);
  };

  const openEdit = (v: any) => {
    setEditing(v);
    setForm({ ...v });
    setFormOpen(true);
  };

  const openDetails = async (v: any) => {
    setSelectedVehicle(v);
    setDetailTab('overview');
    try {
      const hist = await apiFetch(`/api/vehicles/${v.vehicle_id}/history`);
      setVehicleHistory(hist);
    } catch {
      setVehicleHistory(null);
    }
  };

  const handleSubmitVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/vehicles/${editing.vehicle_id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        setFeedback({ type: 'success', message: `Updated vehicle ${form.registration_number}` });
      } else {
        await apiFetch('/api/vehicles', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setFeedback({ type: 'success', message: `Registered new vehicle ${form.registration_number}` });
      }
      setFormOpen(false);
      await loadVehicles();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleStatusChange = async (v: any, newStatus: VehicleStatus) => {
    try {
      await apiFetch(`/api/vehicles/${v.vehicle_id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus }),
      });
      setFeedback({ type: 'success', message: `${v.registration_number} status set to ${newStatus}` });
      await loadVehicles();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, vehicle } = confirmAction;
    try {
      if (type === 'archive') {
        await apiFetch(`/api/vehicles/${vehicle.vehicle_id}/archive`, { method: 'PATCH' });
        setFeedback({ type: 'success', message: `Archived ${vehicle.registration_number}` });
      } else {
        await apiFetch(`/api/vehicles/${vehicle.vehicle_id}`, { method: 'DELETE' });
        setFeedback({ type: 'success', message: `Deleted ${vehicle.registration_number}` });
      }
      setConfirmAction(null);
      await loadVehicles();
    } catch (err: any) {
      setConfirmAction(null);
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleDocFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Document file must be under 2 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocForm((f) => ({ ...f, file_name: file.name, file_data_url: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    try {
      await apiFetch(`/api/vehicles/${selectedVehicle.vehicle_id}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          ...docForm,
          file_name: docForm.file_name || `${docForm.doc_type.replace(/\s+/g, '_')}.pdf`,
        }),
      });
      setFeedback({ type: 'success', message: `${docForm.doc_type} uploaded for ${selectedVehicle.registration_number}` });
      setDocForm({ ...docForm, doc_number: '', file_name: '', file_data_url: '' });
      await loadVehicles();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const filteredData = useMemo(() => {
    if (statusFilter === 'ALL') return vehicles;
    return vehicles.filter((v) => v.status === statusFilter);
  }, [vehicles, statusFilter]);

  const columns: TableColumn<Vehicle>[] = [
    {
      key: 'vehicle_id',
      label: 'Vehicle ID',
      sortable: true,
      sortValue: (r) => r.vehicle_id,
      render: (r) => <span className="font-mono text-xs font-medium text-slate-900">{r.vehicle_id}</span>,
    },
    {
      key: 'registration_number',
      label: 'Registration',
      sortable: true,
      sortValue: (r) => r.registration_number,
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900">{r.registration_number}</div>
          <div className="text-xs text-slate-500">{r.vehicle_name}</div>
        </div>
      ),
    },
    {
      key: 'model',
      label: 'Model / Type',
      sortable: true,
      sortValue: (r) => r.model,
      render: (r) => (
        <div>
          <div className="text-xs font-medium text-slate-800">{r.manufacturer} {r.model}</div>
          <div className="text-xs text-slate-500">{r.vehicle_type} · {r.ownership_type}</div>
        </div>
      ),
    },
    {
      key: 'capacity',
      label: 'Seats (Occ / Cap)',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.occupancy_pct || 0,
      render: (r) => (
        <div className="font-mono text-xs tabular-nums">
          <span className="font-semibold text-slate-900">{r.allocated_seats ?? 0}</span> / {r.seating_capacity}
          <div className="text-[11px] text-slate-500">{r.occupancy_pct ?? 0}% used</div>
        </div>
      ),
    },
    {
      key: 'assignment',
      label: 'Route & Driver',
      render: (r) => (
        <div className="text-xs">
          <div className="text-slate-800">{r.assigned_route_name || 'Unassigned'}</div>
          <div className="text-slate-500">{r.assigned_driver_name || 'No driver'}</div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) =>
        permission.edit && !showArchived ? (
          <select
            value={r.status}
            onChange={(e) => handleStatusChange(r, e.target.value as VehicleStatus)}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
          >
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        ) : (
          <StatusText status={r.status} />
        ),
    },
    {
      key: 'doc_expiry_status',
      label: 'Documents',
      render: (r) => <StatusText status={r.doc_expiry_status || 'Valid'} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="View details, documents & history"
            onClick={() => openDetails(r)}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700"
          >
            <Eye className="h-4 w-4" />
          </button>
          {permission.edit && (
            <button
              type="button"
              title="Edit vehicle"
              onClick={() => openEdit(r)}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-blue-700"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
          {permission.edit && !showArchived && (
            <button
              type="button"
              title="Archive vehicle"
              onClick={() => setConfirmAction({ type: 'archive', vehicle: r })}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-amber-700"
            >
              <Archive className="h-4 w-4" />
            </button>
          )}
          {permission.delete && (
            <button
              type="button"
              title="Delete vehicle"
              onClick={() => setConfirmAction({ type: 'delete', vehicle: r })}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-rose-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vehicle Fleet Management"
        subtitle="Manage university-owned and leased buses, capacity limits, compliance documents, and lifecycle history."
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap ${
                showArchived ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showArchived ? 'Viewing Archived Fleet' : 'View Archived'}
            </button>
            {permission.create && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Register Vehicle
              </button>
            )}
          </>
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <DataTable
        data={filteredData}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search ID, registration, model, driver..."
        searchKeys={(r) => `${r.vehicle_id} ${r.registration_number} ${r.vehicle_name} ${r.model} ${r.assigned_driver_name || ''}`}
        filterSlot={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        }
      />

      {/* Add / Edit Modal */}
      <Modal
        open={formOpen}
        title={editing ? `Edit Vehicle · ${editing.registration_number}` : 'Register New Fleet Vehicle'}
        subtitle="All required compliance identifiers and seating capacities are validated server-side."
        onClose={() => setFormOpen(false)}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmitVehicle} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Registration Number *</label>
            <input
              type="text"
              required
              disabled={Boolean(editing)}
              value={form.registration_number}
              onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
              placeholder="KA-01-UE-4107"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Vehicle Name *</label>
            <input
              type="text"
              required
              value={form.vehicle_name}
              onChange={(e) => setForm({ ...form, vehicle_name: e.target.value })}
              placeholder="Campus Coach Gamma"
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Manufacturer *</label>
            <input
              type="text"
              required
              value={form.manufacturer}
              onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Model *</label>
            <input
              type="text"
              required
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Vehicle Type</label>
            <select
              value={form.vehicle_type}
              onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            >
              <option>Coach Bus (50-Seater)</option>
              <option>Standard Bus (40-Seater)</option>
              <option>Electric Minibus (24-Seater)</option>
              <option>Faculty Shuttle (18-Seater)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700">Ownership Type</label>
            <select
              value={form.ownership_type}
              onChange={(e) => setForm({ ...form, ownership_type: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            >
              <option>University Owned</option>
              <option>Leased</option>
              <option>Contracted Vendor</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700">Manufacturing Year</label>
            <input
              type="number"
              value={form.manufacturing_year}
              onChange={(e) => setForm({ ...form, manufacturing_year: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Purchase Date</label>
            <input
              type="date"
              value={form.purchase_date}
              onChange={(e) => setForm({ ...form, purchase_date: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Purchase Cost (₹)</label>
            <input
              type="number"
              value={form.purchase_cost}
              onChange={(e) => setForm({ ...form, purchase_cost: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Fuel Type</label>
            <select
              value={form.fuel_type}
              onChange={(e) => setForm({ ...form, fuel_type: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            >
              <option>Diesel</option>
              <option>Electric</option>
              <option>CNG</option>
              <option>Petrol</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700">Seating Capacity *</label>
            <input
              type="number"
              required
              min={1}
              value={form.seating_capacity}
              onChange={(e) => setForm({ ...form, seating_capacity: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Standing Capacity</label>
            <input
              type="number"
              min={0}
              value={form.standing_capacity}
              onChange={(e) => setForm({ ...form, standing_capacity: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Engine Number</label>
            <input
              type="text"
              value={form.engine_number}
              onChange={(e) => setForm({ ...form, engine_number: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Chassis Number</label>
            <input
              type="text"
              value={form.chassis_number}
              onChange={(e) => setForm({ ...form, chassis_number: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Current Odometer (km)</label>
            <input
              type="number"
              min={0}
              value={form.current_odometer}
              onChange={(e) => setForm({ ...form, current_odometer: Number(e.target.value) })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as VehicleStatus })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700">Remarks</label>
            <textarea
              rows={2}
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-md border border-slate-200 px-4 py-2 font-medium text-slate-700">
              Cancel
            </button>
            <button type="submit" className="rounded-md bg-[#0F2140] px-4 py-2 font-medium text-white hover:bg-[#162B50]">
              {editing ? 'Save Changes' : 'Register Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail / Documents / History Modal */}
      <Modal
        open={Boolean(selectedVehicle)}
        title={selectedVehicle ? `${selectedVehicle.registration_number} · ${selectedVehicle.vehicle_name}` : ''}
        subtitle={selectedVehicle ? `${selectedVehicle.vehicle_id} · ${selectedVehicle.manufacturer} ${selectedVehicle.model}` : ''}
        onClose={() => setSelectedVehicle(null)}
        maxWidth="max-w-4xl"
      >
        {selectedVehicle && (
          <div className="space-y-5">
            <div className="flex gap-1 border-b border-slate-200 pb-3">
              {(['overview', 'documents', 'history'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDetailTab(tab)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                    detailTab === tab ? 'bg-[#0F2140] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab === 'overview' ? 'Capacity & Specs' : tab === 'documents' ? 'Compliance Documents' : 'Vehicle History'}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="md:col-span-1">
                  <SafeImage
                    src={selectedVehicle.photo_url}
                    alt={selectedVehicle.vehicle_name}
                    fallbackLabel={selectedVehicle.registration_number}
                    className="h-44 w-full rounded-md object-cover border border-slate-200"
                  />
                </div>
                <div className="md:col-span-2 space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                    <div>
                      <div className="text-slate-500">Total Capacity</div>
                      <div className="font-mono text-base font-semibold text-slate-900">{selectedVehicle.seating_capacity}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Allocated Seats</div>
                      <div className="font-mono text-base font-semibold text-blue-700">{selectedVehicle.allocated_seats}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Reserved</div>
                      <div className="font-mono text-base font-semibold text-slate-900">{selectedVehicle.reserved_seats}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Available</div>
                      <div className="font-mono text-base font-semibold text-emerald-700">{selectedVehicle.available_seats}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-slate-700">
                    <div><span className="text-slate-500">Fuel:</span> {selectedVehicle.fuel_type}</div>
                    <div><span className="text-slate-500">Odometer:</span> <span className="font-mono">{Number(selectedVehicle.current_odometer).toLocaleString()} km</span></div>
                    <div><span className="text-slate-500">Engine No:</span> <span className="font-mono">{selectedVehicle.engine_number}</span></div>
                    <div><span className="text-slate-500">Chassis No:</span> <span className="font-mono">{selectedVehicle.chassis_number}</span></div>
                    <div><span className="text-slate-500">Assigned Route:</span> {selectedVehicle.assigned_route_name || 'None'}</div>
                    <div><span className="text-slate-500">Assigned Driver:</span> {selectedVehicle.assigned_driver_name || 'None'}</div>
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'documents' && (
              <div className="space-y-5 text-xs">
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {(selectedVehicle.documents || []).length === 0 ? (
                    <div className="p-4 text-slate-500">No compliance documents uploaded yet.</div>
                  ) : (
                    selectedVehicle.documents.map((doc: any) => (
                      <div key={doc.doc_id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                        <div className="flex items-center gap-2.5">
                          <FileText className="h-4 w-4 text-blue-700" />
                          <div>
                            <div className="font-semibold text-slate-900">{doc.doc_type} · <span className="font-mono">{doc.doc_number}</span></div>
                            <div className="text-slate-500">Issued {doc.issue_date} · Expires {doc.expiry_date} · File: {doc.file_name}</div>
                          </div>
                        </div>
                        <StatusText status={doc.verification_status} />
                      </div>
                    ))
                  )}
                </div>

                {permission.edit && (
                  <form onSubmit={handleAddDocument} className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="font-semibold text-slate-900">Upload / Renew Vehicle Document</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <select
                        value={docForm.doc_type}
                        onChange={(e) => setDocForm({ ...docForm, doc_type: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                      >
                        {DOC_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Document Number *"
                        value={docForm.doc_number}
                        onChange={(e) => setDocForm({ ...docForm, doc_number: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                      />
                      <select
                        value={docForm.verification_status}
                        onChange={(e) => setDocForm({ ...docForm, verification_status: e.target.value })}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                      >
                        <option>Verified</option>
                        <option>Pending</option>
                      </select>
                      <div>
                        <label className="text-[11px] text-slate-500">Issue Date</label>
                        <input
                          type="date"
                          required
                          value={docForm.issue_date}
                          onChange={(e) => setDocForm({ ...docForm, issue_date: e.target.value })}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Expiry Date</label>
                        <input
                          type="date"
                          required
                          value={docForm.expiry_date}
                          onChange={(e) => setDocForm({ ...docForm, expiry_date: e.target.value })}
                          className="mt-0.5 w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Upload File (PDF/Image)</label>
                        <label className="mt-0.5 flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 hover:bg-slate-50">
                          <Upload className="h-3.5 w-3.5" />
                          <span className="truncate">{docForm.file_name || 'Choose file...'}</span>
                          <input type="file" accept=".pdf,image/*" onChange={handleDocFile} className="hidden" />
                        </label>
                      </div>
                    </div>
                    <button type="submit" className="rounded bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800">
                      Save Document
                    </button>
                  </form>
                )}
              </div>
            )}

            {detailTab === 'history' && (
              <div className="space-y-4 text-xs">
                <div>
                  <h4 className="font-semibold text-slate-800 mb-1.5">Route & Driver Assignment History</h4>
                  <div className="rounded border border-slate-200 divide-y divide-slate-100">
                    {(vehicleHistory?.assignments || []).map((a: any) => (
                      <div key={a.assignment_id} className="flex justify-between p-2.5">
                        <span>{a.route_name} · Driver: {a.driver_name || 'N/A'}</span>
                        <span className="font-mono text-slate-500">{a.start_date} ({a.status})</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-800 mb-1.5">Maintenance & Fuel History</h4>
                  <div className="rounded border border-slate-200 divide-y divide-slate-100">
                    {(vehicleHistory?.maintenance || []).map((m: any) => (
                      <div key={m.request_id} className="flex justify-between p-2.5">
                        <span>[Maint] {m.service_category} · {m.reported_fault}</span>
                        <span className="font-mono">₹{Number(m.actual_cost || m.estimated_cost).toLocaleString()}</span>
                      </div>
                    ))}
                    {(vehicleHistory?.fuel || []).map((f: any) => (
                      <div key={f.fuel_id} className="flex justify-between p-2.5">
                        <span>[Fuel] {f.fuel_date} · {f.quantity_litres} L @ {f.fuel_station}</span>
                        <span className="font-mono">₹{Number(f.total_cost).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.type === 'delete' ? 'Delete Vehicle Record?' : 'Archive Vehicle?'}
        message={
          confirmAction?.type === 'delete'
            ? `Permanently delete ${confirmAction.vehicle.registration_number}? Deletion is blocked if active passenger allocations or trips exist.`
            : `Move ${confirmAction?.vehicle.registration_number} to archived retired fleet?`
        }
        confirmLabel={confirmAction?.type === 'delete' ? 'Delete' : 'Archive'}
        destructive={confirmAction?.type === 'delete'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
