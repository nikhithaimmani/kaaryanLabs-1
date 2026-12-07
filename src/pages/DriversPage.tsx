import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Plus, ShieldCheck, UserPlus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, SafeImage, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function DriversPage({ permission }: { permission: ModulePermission }) {
  const [tab, setTab] = useState<'drivers' | 'staff' | 'roster'>('drivers');
  const [data, setData] = useState<{ drivers: any[]; staff: any[]; attendance: any[] }>({ drivers: [], staff: [], attendance: [] });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [selectedDriver, setSelectedDriver] = useState<any | null>(null);
  const [addDriverOpen, setAddDriverOpen] = useState(false);
  const [addStaffOpen, setAddStaffOpen] = useState(false);

  const [driverForm, setDriverForm] = useState({
    full_name: '',
    mobile: '',
    email: '',
    address: '',
    emergency_contact: '',
    employment_type: 'Permanent',
    licence_number: '',
    licence_category: 'Heavy Passenger Vehicle (HPV)',
    licence_expiry: '2028-12-31',
    medical_clearance_date: '2026-06-01',
    training_record: 'Defensive Driving',
  });

  const [staffForm, setStaffForm] = useState({
    full_name: '',
    role_type: 'Conductor',
    mobile: '',
    email: '',
    shift: 'Morning (06:30-14:30)',
  });

  const [rosterForm, setRosterForm] = useState({
    person_name: '',
    driver_id: '',
    date: '2026-12-07',
    shift: 'Morning',
    status: 'Present',
    substitute_driver_id: '',
    overtime_hours: 0,
    remarks: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ drivers: any[]; staff: any[]; attendance: any[] }>('/api/drivers');
      setData(res);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/drivers', { method: 'POST', body: JSON.stringify(driverForm) });
      setFeedback({ type: 'success', message: `Driver ${driverForm.full_name} added.` });
      setAddDriverOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/staff', { method: 'POST', body: JSON.stringify(staffForm) });
      setFeedback({ type: 'success', message: `Staff member ${staffForm.full_name} added.` });
      setAddStaffOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAddRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const drv = data.drivers.find((d) => d.driver_id === rosterForm.driver_id);
      await apiFetch('/api/driver-attendance', {
        method: 'POST',
        body: JSON.stringify({
          ...rosterForm,
          person_name: drv ? drv.full_name : rosterForm.person_name,
        }),
      });
      setFeedback({ type: 'success', message: 'Duty roster entry recorded.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const driverCols: TableColumn<any>[] = [
    {
      key: 'driver_id',
      label: 'Driver',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <SafeImage src={r.photo_url} alt={r.full_name} className="h-8 w-8 rounded-full object-cover border border-slate-200" />
          <div>
            <div className="text-xs font-semibold text-slate-900">{r.full_name}</div>
            <div className="font-mono text-[11px] text-slate-500">{r.driver_id} · {r.employment_type}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      label: 'Contact',
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono text-slate-800">{r.mobile}</div>
          <div className="text-slate-500">{r.email}</div>
        </div>
      ),
    },
    {
      key: 'licence',
      label: 'Licence & Expiry',
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono text-slate-900">{r.licence_number}</div>
          <div className="text-slate-500">Expires {r.licence_expiry} · {r.licence_verified}</div>
        </div>
      ),
    },
    {
      key: 'assignment',
      label: 'Assigned Vehicle / Route',
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono text-slate-800">{r.assigned_vehicle_reg || 'Standby'}</div>
          <div className="text-slate-500">{r.assigned_route_name || 'Unassigned'}</div>
        </div>
      ),
    },
    {
      key: 'perf',
      label: 'Performance',
      align: 'right',
      render: (r) => (
        <div className="font-mono text-xs tabular-nums">
          <div>{r.trips_completed ?? 0} trips</div>
          <div className="text-slate-500">{r.incident_count ?? 0} incidents</div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusText status={r.availability_status} />,
    },
    {
      key: 'action',
      label: 'Profile',
      render: (r) => (
        <button type="button" onClick={() => setSelectedDriver(r)} className="text-xs font-medium text-blue-700 hover:underline">
          View
        </button>
      ),
    },
  ];

  const staffCols: TableColumn<any>[] = [
    { key: 'id', label: 'Staff ID', render: (r) => <span className="font-mono text-xs">{r.staff_id}</span> },
    { key: 'name', label: 'Name', render: (r) => <span className="text-xs font-semibold text-slate-900">{r.full_name}</span> },
    { key: 'role', label: 'Role', render: (r) => <span className="text-xs text-slate-700">{r.role_type}</span> },
    { key: 'shift', label: 'Shift', render: (r) => <span className="text-xs text-slate-600">{r.shift}</span> },
    { key: 'mobile', label: 'Mobile', render: (r) => <span className="font-mono text-xs">{r.mobile}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Driver & Transport Staff Management"
        subtitle="Manage driver profiles, HPV licences, medical clearances, conductors, attendants, duty rosters, and performance."
        actions={
          permission.create && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAddStaffOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <UserPlus className="h-4 w-4" />
                Add Staff
              </button>
              <button
                type="button"
                onClick={() => setAddDriverOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
              >
                <Plus className="h-4 w-4" />
                Add Driver
              </button>
            </div>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {([
          ['drivers', 'Drivers & Performance'],
          ['staff', 'Conductors, Attendants & Supervisors'],
          ['roster', 'Duty Roster & Leave'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'drivers' && (
        <DataTable
          data={data.drivers}
          columns={driverCols}
          loading={loading}
          searchPlaceholder="Search driver name, ID, licence number..."
          searchKeys={(r) => `${r.driver_id} ${r.full_name} ${r.licence_number} ${r.mobile}`}
        />
      )}

      {tab === 'staff' && (
        <DataTable
          data={data.staff}
          columns={staffCols}
          loading={loading}
          searchPlaceholder="Search conductors, attendants, supervisors..."
          searchKeys={(r) => `${r.staff_id} ${r.full_name} ${r.role_type}`}
        />
      )}

      {tab === 'roster' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-blue-700" />
              Driver Duty Roster, Leave & Overtime Log
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              {data.attendance.map((a) => (
                <div key={a.attendance_id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-semibold text-slate-900">{a.person_name} · {a.shift} Shift</div>
                    <div className="text-slate-500">
                      {a.date} {a.overtime_hours > 0 ? `· Overtime: ${a.overtime_hours}h` : ''} {a.substitute_driver_id ? `· Substitute: ${a.substitute_driver_id}` : ''} · {a.remarks}
                    </div>
                  </div>
                  <StatusText status={a.status} />
                </div>
              ))}
            </div>
          </div>

          {permission.edit && (
            <form onSubmit={handleAddRoster} className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-5 space-y-3 text-xs h-fit">
              <h3 className="text-sm font-semibold text-slate-900">Record Duty / Leave / Substitute</h3>
              <select
                required
                value={rosterForm.driver_id}
                onChange={(e) => setRosterForm({ ...rosterForm, driver_id: e.target.value })}
                className="w-full rounded border border-slate-200 px-3 py-2"
              >
                <option value="">Select Driver *</option>
                {data.drivers.map((d) => (
                  <option key={d.driver_id} value={d.driver_id}>{d.full_name}</option>
                ))}
              </select>
              <input type="date" value={rosterForm.date} onChange={(e) => setRosterForm({ ...rosterForm, date: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2 font-mono" />
              <div className="grid grid-cols-2 gap-2">
                <select value={rosterForm.shift} onChange={(e) => setRosterForm({ ...rosterForm, shift: e.target.value })} className="rounded border border-slate-200 px-2.5 py-2">
                  <option>Morning</option>
                  <option>Afternoon</option>
                  <option>Evening</option>
                </select>
                <select value={rosterForm.status} onChange={(e) => setRosterForm({ ...rosterForm, status: e.target.value })} className="rounded border border-slate-200 px-2.5 py-2">
                  <option>Present</option>
                  <option>Absent</option>
                  <option>Leave</option>
                  <option>Overtime</option>
                </select>
              </div>
              <select
                value={rosterForm.substitute_driver_id}
                onChange={(e) => setRosterForm({ ...rosterForm, substitute_driver_id: e.target.value })}
                className="w-full rounded border border-slate-200 px-3 py-2"
              >
                <option value="">Substitute Driver (if Leave/Absent)</option>
                {data.drivers.map((d) => (
                  <option key={d.driver_id} value={d.driver_id}>{d.full_name}</option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                placeholder="Overtime hours"
                value={rosterForm.overtime_hours}
                onChange={(e) => setRosterForm({ ...rosterForm, overtime_hours: Number(e.target.value) })}
                className="w-full rounded border border-slate-200 px-3 py-2 font-mono"
              />
              <input
                type="text"
                placeholder="Remarks"
                value={rosterForm.remarks}
                onChange={(e) => setRosterForm({ ...rosterForm, remarks: e.target.value })}
                className="w-full rounded border border-slate-200 px-3 py-2"
              />
              <button type="submit" className="w-full rounded-md bg-blue-700 px-4 py-2 font-medium text-white">Save Roster Entry</button>
            </form>
          )}
        </div>
      )}

      {/* Driver Profile Modal */}
      <Modal open={Boolean(selectedDriver)} title={selectedDriver?.full_name || ''} subtitle={selectedDriver?.driver_id} onClose={() => setSelectedDriver(null)}>
        {selectedDriver && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-4">
              <SafeImage src={selectedDriver.photo_url} alt={selectedDriver.full_name} className="h-16 w-16 rounded-full object-cover border border-slate-200" />
              <div>
                <div className="text-sm font-semibold text-slate-900">{selectedDriver.full_name}</div>
                <div className="text-slate-500">{selectedDriver.employment_type} · Joined {selectedDriver.joining_date}</div>
                <div className="mt-1"><StatusText status={selectedDriver.availability_status} /></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
              <div><span className="text-slate-500">Licence No:</span> <span className="font-mono font-semibold">{selectedDriver.licence_number}</span></div>
              <div><span className="text-slate-500">Category:</span> {selectedDriver.licence_category}</div>
              <div><span className="text-slate-500">Licence Expiry:</span> <span className="font-mono">{selectedDriver.licence_expiry}</span></div>
              <div><span className="text-slate-500">Medical Clearance:</span> <span className="font-mono">{selectedDriver.medical_clearance_date}</span></div>
              <div className="col-span-2"><span className="text-slate-500">Training Record:</span> {selectedDriver.training_record || 'None recorded'}</div>
              <div className="col-span-2"><span className="text-slate-500">Address:</span> {selectedDriver.address}</div>
              <div className="col-span-2"><span className="text-slate-500">Emergency Contact:</span> {selectedDriver.emergency_contact}</div>
            </div>
            <div className="flex items-center gap-2 text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              <span>Licence verification status: {selectedDriver.licence_verified}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Driver Modal */}
      <Modal open={addDriverOpen} title="Add University Driver" onClose={() => setAddDriverOpen(false)}>
        <form onSubmit={handleAddDriver} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <input type="text" required placeholder="Full Name *" value={driverForm.full_name} onChange={(e) => setDriverForm({ ...driverForm, full_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <input type="text" required placeholder="Mobile Number *" value={driverForm.mobile} onChange={(e) => setDriverForm({ ...driverForm, mobile: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="email" placeholder="Email" value={driverForm.email} onChange={(e) => setDriverForm({ ...driverForm, email: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <input type="text" placeholder="Emergency Contact" value={driverForm.emergency_contact} onChange={(e) => setDriverForm({ ...driverForm, emergency_contact: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <input type="text" required placeholder="Driving Licence Number *" value={driverForm.licence_number} onChange={(e) => setDriverForm({ ...driverForm, licence_number: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="date" required value={driverForm.licence_expiry} onChange={(e) => setDriverForm({ ...driverForm, licence_expiry: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" placeholder="Training & Safety Clearance" value={driverForm.training_record} onChange={(e) => setDriverForm({ ...driverForm, training_record: e.target.value })} className="sm:col-span-2 rounded border border-slate-200 px-3 py-2" />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddDriverOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 text-white font-medium">Save Driver</button>
          </div>
        </form>
      </Modal>

      {/* Add Staff Modal */}
      <Modal open={addStaffOpen} title="Add Transport Support Staff" onClose={() => setAddStaffOpen(false)}>
        <form onSubmit={handleAddStaff} className="space-y-3 text-xs">
          <input type="text" required placeholder="Full Name *" value={staffForm.full_name} onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
          <select value={staffForm.role_type} onChange={(e) => setStaffForm({ ...staffForm, role_type: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2">
            <option>Conductor</option>
            <option>Bus Attendant</option>
            <option>Transport Supervisor</option>
          </select>
          <input type="text" required placeholder="Mobile *" value={staffForm.mobile} onChange={(e) => setStaffForm({ ...staffForm, mobile: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" placeholder="Assigned Shift" value={staffForm.shift} onChange={(e) => setStaffForm({ ...staffForm, shift: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddStaffOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 text-white font-medium">Save Staff</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
