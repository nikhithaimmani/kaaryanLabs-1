import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Fuel, Plus, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, KpiCard, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function FuelPage({ permission }: { permission: ModulePermission }) {
  const [records, setRecords] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    vehicle_id: 'VEH-001',
    fuel_station: '',
    fuel_type: 'Diesel',
    quantity_litres: 80,
    price_per_litre: 91.5,
    fuel_date: '2026-12-07',
    odometer_reading: 48680,
    receipt_name: '',
    receipt_data_url: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fuel, vehs] = await Promise.all([
        apiFetch<any[]>('/api/fuel'),
        apiFetch<any[]>('/api/vehicles').catch(() => []),
      ]);
      setRecords(fuel);
      setVehicles(vehs);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const totalLitres = records.reduce((s, r) => s + Number(r.quantity_litres || 0), 0);
    const totalCost = records.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const anomalies = records.filter((r) => r.approval_status === 'Flagged' || r.anomaly_flag).length;
    const avgCost = records.length > 0 ? totalCost / records.length : 0;
    return { totalLitres, totalCost, anomalies, avgCost };
  }, [records]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, receipt_name: file.name, receipt_data_url: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>('/api/fuel', { method: 'POST', body: JSON.stringify(form) });
      setFeedback({
        type: res.anomaly_flag ? 'error' : 'success',
        message: res.anomaly_flag
          ? `Fuel entry saved and flagged for review: ${res.anomaly_flag}`
          : 'Fuel transaction logged and mileage calculated.',
      });
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleApproval = async (id: string, approval_status: string) => {
    try {
      await apiFetch(`/api/fuel/${id}/approve`, { method: 'PATCH', body: JSON.stringify({ approval_status }) });
      setFeedback({ type: 'success', message: `Fuel record ${id} marked ${approval_status}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const cols: TableColumn<any>[] = [
    { key: 'id', label: 'Fuel ID', render: (r) => <span className="font-mono text-xs">{r.fuel_id}</span> },
    {
      key: 'vehicle',
      label: 'Vehicle',
      render: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-slate-900">{r.registration_number}</div>
          <div className="text-[11px] text-slate-500">{r.fuel_station} · {r.fuel_date}</div>
        </div>
      ),
    },
    {
      key: 'qty',
      label: 'Qty (L) & Rate',
      align: 'right',
      render: (r) => (
        <div className="font-mono text-xs tabular-nums">
          {r.quantity_litres} L @ ₹{r.price_per_litre}
        </div>
      ),
    },
    {
      key: 'cost',
      label: 'Total Cost',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.total_cost,
      render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.total_cost).toLocaleString()}</span>,
    },
    {
      key: 'mileage',
      label: 'Odometer & Mileage',
      align: 'right',
      render: (r) => (
        <div className="font-mono text-xs">
          <div>{Number(r.odometer_reading).toLocaleString()} km</div>
          <div className={r.anomaly_flag ? 'text-rose-700 font-semibold' : 'text-slate-500'}>
            {r.mileage_kmpl ? `${r.mileage_kmpl} km/L` : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status & Alerts',
      render: (r) => (
        <div>
          <StatusText status={r.approval_status} />
          {r.anomaly_flag && <div className="text-[11px] text-rose-700 max-w-[200px]">{r.anomaly_flag}</div>}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Review',
      render: (r) =>
        permission.approve && (r.approval_status === 'Pending' || r.approval_status === 'Flagged') ? (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => handleApproval(r.fuel_id, 'Approved')}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white"
            >
              <Check className="h-3 w-3" />
              Approve
            </button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">{r.entered_by}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fuel & Energy Management"
        subtitle="Track fuel receipts, odometer-verified mileage, expenditure analytics, and abnormal consumption alerts."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Log Fuel Transaction
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Fuel Volume" value={`${stats.totalLitres.toFixed(1)} L`} icon={Fuel} tone="blue" />
        <KpiCard label="Total Fuel Expenditure" value={`₹${Math.round(stats.totalCost).toLocaleString()}`} icon={Fuel} tone="neutral" />
        <KpiCard label="Avg Transaction Cost" value={`₹${Math.round(stats.avgCost).toLocaleString()}`} icon={Fuel} tone="green" />
        <KpiCard label="Consumption Anomalies" value={stats.anomalies} subtext="Flagged for human review" icon={AlertTriangle} tone={stats.anomalies > 0 ? 'red' : 'green'} />
      </div>

      <DataTable
        data={records}
        columns={cols}
        loading={loading}
        searchPlaceholder="Search vehicle, fuel station, receipt..."
        searchKeys={(r) => `${r.fuel_id} ${r.registration_number} ${r.fuel_station} ${r.approval_status}`}
      />

      <Modal open={modalOpen} title="Log Fuel Transaction" subtitle="Mileage and abnormal consumption flags are automatically computed from odometer delta." onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3 text-xs">
          <select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {vehicles.map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_id}>{v.registration_number} (Odo: {v.current_odometer})</option>
            ))}
          </select>
          <input type="text" required placeholder="Fuel Station *" value={form.fuel_station} onChange={(e) => setForm({ ...form, fuel_station: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <select value={form.fuel_type} onChange={(e) => setForm({ ...form, fuel_type: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Diesel</option>
            <option>CNG</option>
            <option>Petrol</option>
            <option>Electric</option>
          </select>
          <input type="date" required value={form.fuel_date} onChange={(e) => setForm({ ...form, fuel_date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" step="0.1" required placeholder="Quantity (L) *" value={form.quantity_litres} onChange={(e) => setForm({ ...form, quantity_litres: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" step="0.01" required placeholder="Price per Litre *" value={form.price_per_litre} onChange={(e) => setForm({ ...form, price_per_litre: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" required placeholder="Current Odometer (km) *" value={form.odometer_reading} onChange={(e) => setForm({ ...form, odometer_reading: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-50">
            <Upload className="h-3.5 w-3.5" />
            <span className="truncate">{form.receipt_name || 'Upload Receipt'}</span>
            <input type="file" accept=".pdf,image/*" onChange={handleFile} className="hidden" />
          </label>
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Submit Fuel Log</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
