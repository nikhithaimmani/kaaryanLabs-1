import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { AuthUser, ModulePermission, UserRole } from '../shared/types.ts';

export function StudentAllocationPage({ user, permission }: { user: AuthUser; permission: ModulePermission }) {
  const isStudent = user.role === UserRole.STUDENT;
  const [tab, setTab] = useState<'allocations' | 'applications'>('allocations');
  const [allocations, setAllocations] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [applyOpen, setApplyOpen] = useState(false);
  const [sisQuery, setSisQuery] = useState(isStudent ? user.linkedEntityId || '' : '');
  const [sisSource, setSisSource] = useState('');
  const [appForm, setAppForm] = useState({
    erp_person_id: isStudent ? user.linkedEntityId || '' : '',
    applicant_name: isStudent ? user.fullName : '',
    department: user.department || '',
    contact: '',
    preferred_route_id: 'RTE-01',
    preferred_pickup_stop_id: 'STP-101',
    preferred_drop_stop_id: 'STP-104',
    requested_start_date: '2026-12-10',
    requested_end_date: '2027-05-31',
    fee_amount: 14500,
    supporting_doc_name: '',
  });

  const [approveModal, setApproveModal] = useState<any | null>(null);
  const [approveForm, setApproveForm] = useState({
    vehicle_id: 'VEH-001',
    seat_number: 'A-12',
    review_notes: '',
  });

  const [directOpen, setDirectOpen] = useState(false);
  const [directForm, setDirectForm] = useState({
    student_id: '',
    student_name: '',
    course: 'B.Tech',
    department: '',
    semester: '1st Sem',
    batch: '2026',
    contact: '',
    guardian_contact: '',
    route_id: 'RTE-01',
    vehicle_id: 'VEH-001',
    pickup_stop_id: 'STP-101',
    drop_stop_id: 'STP-104',
    seat_number: 'A-15',
    allocation_type: 'Regular',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [allocData, appData, routeData] = await Promise.all([
        apiFetch<any[]>('/api/student-allocations'),
        apiFetch<any[]>('/api/applications?type=Student'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setAllocations(allocData);
      setApplications(appData);
      setRoutes(routeData);
      if (permission.approve) {
        const vData = await apiFetch<any[]>('/api/vehicles').catch(() => []);
        setVehicles(vData);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [permission.approve]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const lookupSis = async (idToFind: string, target: 'app' | 'direct') => {
    if (!idToFind.trim()) return;
    try {
      const res = await apiFetch<{ source: string; record: any }>(`/api/erp/students/${encodeURIComponent(idToFind.trim())}`);
      setSisSource(res.source);
      if (target === 'app') {
        setAppForm((f) => ({
          ...f,
          erp_person_id: res.record.student_id,
          applicant_name: res.record.student_name,
          department: res.record.department,
          contact: res.record.contact,
        }));
      } else {
        setDirectForm((f) => ({
          ...f,
          student_id: res.record.student_id,
          student_name: res.record.student_name,
          course: res.record.course,
          department: res.record.department,
          semester: res.record.semester,
          batch: res.record.batch,
          contact: res.record.contact,
          guardian_contact: res.record.guardian_contact,
        }));
      }
      setFeedback({ type: 'success', message: `Loaded student profile from ${res.source}` });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleSubmitApp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ ...appForm, applicant_type: 'Student' }),
      });
      setFeedback({ type: 'success', message: 'Transport application submitted for approval.' });
      setApplyOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleDecision = async (appId: string, decision: string) => {
    try {
      await apiFetch(`/api/applications/${appId}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          ...approveForm,
        }),
      });
      setFeedback({ type: 'success', message: `Application ${appId} marked ${decision}.` });
      setApproveModal(null);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleDirectAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/student-allocations', {
        method: 'POST',
        body: JSON.stringify(directForm),
      });
      setFeedback({ type: 'success', message: `Allocated ${directForm.student_name} to seat ${directForm.seat_number}` });
      setDirectOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleAllocationStatus = async (allocId: string, status: string) => {
    try {
      await apiFetch(`/api/student-allocations/${allocId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFeedback({ type: 'success', message: `Allocation ${allocId} updated to ${status}` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const allocCols: TableColumn<any>[] = [
    {
      key: 'student',
      label: 'Student (SIS Ref)',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">{r.student_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.student_id} · {r.course} · {r.department}</div>
        </div>
      ),
    },
    {
      key: 'route',
      label: 'Route & Vehicle',
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{r.route_number} · {r.route_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.registration_number} · Seat {r.seat_number}</div>
        </div>
      ),
    },
    {
      key: 'stops',
      label: 'Pickup / Drop Stop',
      render: (r) => (
        <div className="text-xs text-slate-600">
          <div>In: {r.pickup_stop_name || r.pickup_stop_id}</div>
          <div>Out: {r.drop_stop_name || r.drop_stop_id}</div>
        </div>
      ),
    },
    {
      key: 'type',
      label: 'Pass Type',
      render: (r) => <span className="text-xs text-slate-700">{r.allocation_type}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusText status={r.status} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        permission.edit ? (
          <select
            value={r.status}
            onChange={(e) => handleAllocationStatus(r.allocation_id, e.target.value)}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
          >
            <option>Active</option>
            <option>Suspended</option>
            <option>Cancelled</option>
            <option>Graduated</option>
          </select>
        ) : (
          <span className="font-mono text-xs text-slate-500">{r.start_date} – {r.end_date}</span>
        ),
    },
  ];

  const appCols: TableColumn<any>[] = [
    { key: 'id', label: 'App ID', render: (r) => <span className="font-mono text-xs">{r.application_id}</span> },
    {
      key: 'applicant',
      label: 'Student',
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900">{r.applicant_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.erp_person_id} · {r.department}</div>
        </div>
      ),
    },
    { key: 'route', label: 'Preferred Route', render: (r) => <span className="text-xs">{r.route_number || r.preferred_route_id} · {r.route_name || ''}</span> },
    { key: 'date', label: 'Applied', render: (r) => <span className="font-mono text-xs">{r.application_date}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'decision',
      label: 'Review',
      render: (r) =>
        permission.approve && (r.status === 'Submitted' || r.status === 'Under Review' || r.status === 'Waitlisted') ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setApproveModal(r)}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <Check className="h-3 w-3" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => handleDecision(r.application_id, 'Rejected')}
              className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <X className="h-3 w-3" />
              Reject
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">{r.reviewed_by || 'Pending'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Transport Allocation"
        subtitle="Integrated with University Student Information System (SIS) for seat assignment, waitlisting, transfers, and temporary passes."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setApplyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              New Transport Application
            </button>
            {permission.approve && (
              <button
                type="button"
                onClick={() => setDirectOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
              >
                <Plus className="h-4 w-4" />
                Allocate / Emergency Pass
              </button>
            )}
          </div>
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('allocations')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'allocations' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          Student Allocations ({allocations.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('applications')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'applications' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          Applications & Waitlist ({applications.length})
        </button>
      </div>

      {tab === 'allocations' ? (
        <DataTable
          data={allocations}
          columns={allocCols}
          loading={loading}
          searchPlaceholder="Search student ID, name, route, seat..."
          searchKeys={(r) => `${r.student_id} ${r.student_name} ${r.route_number} ${r.seat_number}`}
        />
      ) : (
        <DataTable
          data={applications}
          columns={appCols}
          loading={loading}
          searchPlaceholder="Search applications..."
          searchKeys={(r) => `${r.application_id} ${r.erp_person_id} ${r.applicant_name}`}
        />
      )}

      {/* Submit Application Modal */}
      <Modal open={applyOpen} title="Student Transport Application" subtitle="Lookup SIS student ID (e.g. STU-2026-0305) to fetch verified records." onClose={() => setApplyOpen(false)}>
        <form onSubmit={handleSubmitApp} className="space-y-4 text-xs">
          {!isStudent && (
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Search SIS Student ID (e.g. STU-2026-0305)"
                value={sisQuery}
                onChange={(e) => setSisQuery(e.target.value)}
                className="flex-1 rounded border border-slate-200 px-3 py-2 font-mono"
              />
              <button
                type="button"
                onClick={() => lookupSis(sisQuery, 'app')}
                className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-2 font-medium text-white"
              >
                <Search className="h-3.5 w-3.5" />
                Fetch SIS
              </button>
            </div>
          )}
          {sisSource && <div className="text-[11px] text-emerald-700">Fetched from: {sisSource}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" required placeholder="Student ID *" value={appForm.erp_person_id} onChange={(e) => setAppForm({ ...appForm, erp_person_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
            <input type="text" required placeholder="Student Name *" value={appForm.applicant_name} onChange={(e) => setAppForm({ ...appForm, applicant_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <input type="text" placeholder="Department" value={appForm.department} onChange={(e) => setAppForm({ ...appForm, department: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <select value={appForm.preferred_route_id} onChange={(e) => setAppForm({ ...appForm, preferred_route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
              {routes.map((r) => (
                <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
              ))}
            </select>
            <input type="date" value={appForm.requested_start_date} onChange={(e) => setAppForm({ ...appForm, requested_start_date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
            <input type="date" value={appForm.requested_end_date} onChange={(e) => setAppForm({ ...appForm, requested_end_date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApplyOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Submit Application</button>
          </div>
        </form>
      </Modal>

      {/* Approve Application Modal */}
      <Modal open={Boolean(approveModal)} title={`Approve Application · ${approveModal?.applicant_name}`} subtitle="Server enforces vehicle seating capacity before issuing seat pass." onClose={() => setApproveModal(null)}>
        {approveModal && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700">Assign Vehicle *</label>
              <select value={approveForm.vehicle_id} onChange={(e) => setApproveForm({ ...approveForm, vehicle_id: e.target.value })} className="mt-1 w-full rounded border border-slate-200 px-3 py-2">
                {vehicles.map((v) => (
                  <option key={v.vehicle_id} value={v.vehicle_id}>
                    {v.registration_number} · {v.available_seats} of {v.seating_capacity} seats free
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700">Seat Number *</label>
              <input type="text" value={approveForm.seat_number} onChange={(e) => setApproveForm({ ...approveForm, seat_number: e.target.value })} className="mt-1 w-full rounded border border-slate-200 px-3 py-2 font-mono" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => handleDecision(approveModal.application_id, 'Waitlisted')} className="rounded border border-amber-300 px-3 py-2 text-amber-800">
                Move to Waitlist
              </button>
              <button type="button" onClick={() => handleDecision(approveModal.application_id, 'Approved')} className="rounded bg-emerald-700 px-4 py-2 font-medium text-white">
                Approve & Issue Pass
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Direct / Emergency / Guest Allocation Modal */}
      <Modal open={directOpen} title="Direct Student / Temporary / Emergency Allocation" onClose={() => setDirectOpen(false)}>
        <form onSubmit={handleDirectAllocate} className="space-y-4 text-xs">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Lookup SIS Student ID (e.g. STU-2026-0305)"
              value={directForm.student_id}
              onChange={(e) => setDirectForm({ ...directForm, student_id: e.target.value })}
              className="flex-1 rounded border border-slate-200 px-3 py-2 font-mono"
            />
            <button type="button" onClick={() => lookupSis(directForm.student_id, 'direct')} className="rounded bg-slate-800 px-3 py-2 text-white">
              Fetch SIS
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="text" required placeholder="Student Name *" value={directForm.student_name} onChange={(e) => setDirectForm({ ...directForm, student_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <input type="text" placeholder="Department" value={directForm.department} onChange={(e) => setDirectForm({ ...directForm, department: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
            <select value={directForm.route_id} onChange={(e) => setDirectForm({ ...directForm, route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
              {routes.map((r) => (
                <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
              ))}
            </select>
            <select value={directForm.vehicle_id} onChange={(e) => setDirectForm({ ...directForm, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
              {vehicles.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number} ({v.available_seats} free)</option>
              ))}
            </select>
            <input type="text" required placeholder="Seat Number *" value={directForm.seat_number} onChange={(e) => setDirectForm({ ...directForm, seat_number: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
            <select value={directForm.allocation_type} onChange={(e) => setDirectForm({ ...directForm, allocation_type: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
              <option>Regular</option>
              <option>Temporary Pass</option>
              <option>Emergency</option>
              <option>Guest</option>
              <option>Waitlist</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDirectOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Create Allocation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
