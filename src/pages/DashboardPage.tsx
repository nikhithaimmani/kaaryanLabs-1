import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  Calendar,
  CreditCard,
  FileWarning,
  GraduationCap,
  MapPin,
  RefreshCw,
  Route,
  ShieldAlert,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api.ts';
import { KpiCard, PageHeader, StatusText } from '../components/ui.tsx';
import { AuthUser, ModuleKey } from '../shared/types.ts';

const CHART_COLORS = ['#1D4ED8', '#0F2140', '#0EA5E9', '#16A34A', '#D97706', '#64748B'];

export function DashboardPage({
  user,
  onNavigate,
}: {
  user: AuthUser;
  onNavigate: (mod: ModuleKey) => void;
}) {
  const [dateFilter, setDateFilter] = useState('2026-12-07');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/dashboard?date=${encodeURIComponent(dateFilter)}`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [dateFilter]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return <div className="p-8 text-sm text-slate-500">Loading Transport ERP Dashboard...</div>;
  }

  if (error) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error}
      </div>
    );
  }

  // Personal Student / Faculty Portal View
  if (data?.personalPortal) {
    const alloc = data.allocations?.[0];
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome, ${user.fullName}`}
          subtitle={`${user.role === 'FACULTY' ? 'Faculty' : 'Student'} Transport Self-Service Portal · ERP ID ${user.linkedEntityId || user.id}`}
          actions={
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <KpiCard
            label="Active Route"
            value={alloc ? `${alloc.route_number} · ${alloc.route_name}` : 'Not Allocated'}
            subtext={alloc ? `Vehicle ${alloc.registration_number} · Seat ${alloc.seat_number}` : 'Submit a transport application'}
            icon={Route}
            tone="blue"
            onClick={() => onNavigate(user.role === 'FACULTY' ? 'faculty_allocations' : 'student_allocations')}
          />
          <KpiCard
            label="Pickup Stop & Time"
            value={alloc ? alloc.pickup_stop_name || alloc.pickup_stop_id : '—'}
            subtext={alloc ? `Scheduled pickup ${alloc.pickup_time || '07:40'}` : 'No active stop'}
            icon={MapPin}
            tone="green"
            onClick={() => onNavigate('routes')}
          />
          <KpiCard
            label="Transport Fee Balance"
            value={`₹${(data.fees || []).reduce((acc: number, f: any) => acc + Math.max(0, f.net_amount - f.paid_amount), 0).toLocaleString()}`}
            subtext={`${(data.fees || []).length} ledger record(s)`}
            icon={CreditCard}
            tone="amber"
            onClick={() => onNavigate('fees')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Recent Boarding & Drop-off Logs</h2>
            <div className="mt-4 divide-y divide-slate-100">
              {(data.attendance || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No transport attendance records yet.</p>
              ) : (
                data.attendance.map((a: any) => (
                  <div key={a.record_id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{a.date} · {a.route_id}</div>
                      <div className="text-slate-500">Method: {a.method}</div>
                    </div>
                    <div className="text-right space-y-1">
                      <div>Boarding: <StatusText status={a.boarding_status} /></div>
                      <div>Drop-off: <StatusText status={a.dropoff_status} /></div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Applications & Requests</h2>
            <div className="mt-4 divide-y divide-slate-100">
              {(data.applications || []).map((app: any) => (
                <div key={app.application_id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{app.application_id} · Route {app.preferred_route_id}</div>
                    <div className="text-slate-500">Applied {app.application_date}</div>
                  </div>
                  <StatusText status={app.status} />
                </div>
              ))}
              {(data.complaints || []).map((c: any) => (
                <div key={c.complaint_id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-medium text-slate-900">{c.complaint_id} · {c.category}</div>
                    <div className="text-slate-500">{c.submission_date}</div>
                  </div>
                  <StatusText status={c.status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const k = data.kpis;
  const c = data.charts;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transport Operations Overview"
        subtitle="Real-time operational summary across university fleet, routes, passenger allocations, finances, and compliance."
        actions={
          <>
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="bg-transparent font-mono text-slate-700 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </>
        }
      />

      {/* Primary KPI Grid (All 17 metrics from spec) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="Total Vehicles" value={k.totalVehicles} subtext="Registered fleet" icon={Bus} tone="blue" onClick={() => onNavigate('vehicles')} />
        <KpiCard label="Active Vehicles" value={k.activeVehicles} subtext="Roadworthy fleet" icon={Bus} tone="green" onClick={() => onNavigate('vehicles')} />
        <KpiCard label="Inactive Vehicles" value={k.inactiveVehicles} subtext="Retired / Out of service" icon={Bus} tone="neutral" onClick={() => onNavigate('vehicles')} />
        <KpiCard label="Vehicles On Duty" value={k.onDutyVehicles} subtext="Assigned / On route" icon={Route} tone="blue" onClick={() => onNavigate('trips')} />
        <KpiCard label="Under Maintenance" value={k.maintenanceVehicles} subtext="Workshop grounded" icon={Wrench} tone="amber" onClick={() => onNavigate('maintenance')} />
        <KpiCard label="Today's Scheduled Trips" value={k.todayScheduledTrips} subtext={`Date ${dateFilter}`} icon={Calendar} tone="blue" onClick={() => onNavigate('trips')} />

        <KpiCard label="Total Drivers" value={k.totalDrivers} subtext="Licensed staff" icon={UserCheck} tone="neutral" onClick={() => onNavigate('drivers')} />
        <KpiCard label="Available Drivers" value={k.availableDrivers} subtext="On duty / Standby" icon={UserCheck} tone="green" onClick={() => onNavigate('drivers')} />
        <KpiCard label="Active Routes" value={k.activeRoutes} subtext="Operating corridors" icon={MapPin} tone="blue" onClick={() => onNavigate('routes')} />
        <KpiCard label="Transport Students" value={k.totalStudents} subtext="Active passes" icon={GraduationCap} tone="blue" onClick={() => onNavigate('student_allocations')} />
        <KpiCard label="Faculty Users" value={k.totalFaculty} subtext="Active faculty passes" icon={Users} tone="neutral" onClick={() => onNavigate('faculty_allocations')} />
        <KpiCard label="Allocated / Avail Seats" value={`${k.allocatedSeats} / ${k.availableSeats}`} subtext={`Total cap: ${k.totalSeats}`} icon={Users} tone="green" onClick={() => onNavigate('student_allocations')} />
      </div>

      {/* Operational Action & Compliance KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Pending Applications"
          value={k.pendingApplications}
          subtext="Awaiting route & seat review"
          icon={Users}
          tone={k.pendingApplications > 0 ? 'amber' : 'green'}
          onClick={() => onNavigate('student_allocations')}
        />
        <KpiCard
          label="Pending Transport Fees"
          value={`₹${Number(k.pendingFeeAmount || 0).toLocaleString()}`}
          subtext={`${k.pendingFeeCount} unpaid/overdue accounts`}
          icon={CreditCard}
          tone={k.pendingFeeCount > 0 ? 'red' : 'green'}
          onClick={() => onNavigate('fees')}
        />
        <KpiCard
          label="Expiring Documents (30d)"
          value={k.expiringDocuments}
          subtext="Insurance, PUC, Fitness, Permits"
          icon={FileWarning}
          tone={k.expiringDocuments > 0 ? 'red' : 'green'}
          onClick={() => onNavigate('vehicles')}
        />
        <KpiCard
          label="Pending Maintenance"
          value={k.pendingMaintenance}
          subtext="Open preventive & repair jobs"
          icon={Wrench}
          tone={k.pendingMaintenance > 0 ? 'amber' : 'green'}
          onClick={() => onNavigate('maintenance')}
        />
      </div>

      {/* Charts Grid (8 real database-driven charts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Vehicle Utilization (Allocated vs Capacity)</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.vehicleUtilization}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="allocated" name="Allocated Seats" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="capacity" name="Total Capacity" fill="#CBD5E1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Route-wise Student & Faculty Allocation</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.routeAllocation}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="route" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="students" name="Students" stackId="a" fill="#0F2140" />
                <Bar dataKey="faculty" name="Faculty" stackId="a" fill="#0EA5E9" />
                <Bar dataKey="capacity" name="Assigned Capacity" fill="#E2E8F0" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Vehicle Availability Breakdown</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={c.vehicleAvailability} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={78} label>
                  {(c.vehicleAvailability || []).map((_: any, idx: number) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Monthly Transport Expenditure (Fuel vs Maintenance)</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.monthlyExpenditure}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="fuel" name="Fuel Spend (₹)" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="maintenance" name="Maintenance Spend (₹)" fill="#D97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Fuel Consumption by Vehicle (Litres)</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.fuelConsumption}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="vehicle" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="litres" name="Litres" fill="#0F2140" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Transport Fee Collection Status (₹)</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.feeCollection}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="billed" name="Net Billed (₹)" fill="#94A3B8" />
                <Bar dataKey="collected" name="Verified Collected (₹)" fill="#16A34A" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Maintenance Expenditure by Category (₹)</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.maintenanceExpenditure}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="cost" name="Cost (₹)" fill="#D97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Passenger Boarding Attendance Summary</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={c.attendanceBreakdown} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={72} label>
                  {(c.attendanceBreakdown || []).map((_: any, idx: number) => (
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Alerts & Reminders + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-700" />
              Compliance Alerts & Operational Reminders
            </h2>
            <span className="font-mono text-xs text-slate-500">{(data.alerts || []).length} active</span>
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {(data.alerts || []).length === 0 ? (
              <p className="py-6 text-xs text-slate-500">All vehicle documents, licences, and schedules are nominal.</p>
            ) : (
              data.alerts.map((al: any) => (
                <div key={al.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{al.title}</div>
                    <div className="text-xs text-slate-500">{al.type} · {al.detail}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText status={al.severity} />
                    <button
                      type="button"
                      onClick={() => onNavigate(al.module as ModuleKey)}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent ERP Transport Activity</h2>
            <span className="text-xs text-slate-500">Live database log</span>
          </div>
          <div className="mt-3 space-y-4 text-xs">
            <div>
              <div className="font-semibold text-slate-700 mb-1">Recent Fee Receipts</div>
              {(data.recentActivity?.payments || []).map((p: any) => (
                <div key={p.payment_id} className="flex justify-between py-1 text-slate-600">
                  <span>{p.receipt_number} · {p.person_id}</span>
                  <span className="font-mono tabular-nums text-emerald-700">+₹{Number(p.amount).toLocaleString()}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-slate-100 pt-3">
              <div className="font-semibold text-slate-700 mb-1">Recent Student Allocations</div>
              {(data.recentActivity?.allocations || []).map((a: any) => (
                <div key={a.allocation_id} className="flex justify-between py-1 text-slate-600">
                  <span>{a.student_name} · {a.route_id}</span>
                  <span className="font-mono">Seat {a.seat_number}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-slate-100 pt-3">
              <div className="font-semibold text-slate-700 mb-1">Recent Maintenance & Incidents</div>
              {(data.recentActivity?.maintenance || []).slice(0, 2).map((m: any) => (
                <div key={m.request_id} className="flex justify-between py-1 text-slate-600">
                  <span>{m.request_id} · {m.vehicle_id} ({m.service_category})</span>
                  <StatusText status={m.approval_status} />
                </div>
              ))}
              {(data.recentActivity?.incidents || []).slice(0, 2).map((i: any) => (
                <div key={i.incident_id} className="flex justify-between py-1 text-slate-600">
                  <span className="inline-flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-amber-600" /> {i.incident_id} · {i.category}</span>
                  <StatusText status={i.investigation_status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
