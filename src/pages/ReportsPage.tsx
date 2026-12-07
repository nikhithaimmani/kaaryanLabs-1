import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { apiFetch, exportRowsToCsv, exportRowsToExcelXml } from '../lib/api.ts';
import { DataTable, PageHeader, TableColumn } from '../components/ui.tsx';

const REPORT_TYPES = [
  { key: 'vehicle_master', label: 'Vehicle Master' },
  { key: 'vehicle_availability', label: 'Vehicle Availability' },
  { key: 'route_master', label: 'Route Master' },
  { key: 'driver_details', label: 'Driver Details' },
  { key: 'student_allocation', label: 'Student Allocation' },
  { key: 'faculty_allocation', label: 'Faculty Allocation' },
  { key: 'route_occupancy', label: 'Route Occupancy' },
  { key: 'seat_availability', label: 'Seat Availability' },
  { key: 'passenger_attendance', label: 'Passenger Attendance' },
  { key: 'trip_history', label: 'Trip History' },
  { key: 'fuel_consumption', label: 'Fuel Consumption' },
  { key: 'mileage', label: 'Vehicle Mileage' },
  { key: 'fuel_expenditure', label: 'Fuel Expenditure' },
  { key: 'maintenance', label: 'Maintenance Jobs' },
  { key: 'vehicle_documents', label: 'Vehicle Documents' },
  { key: 'document_expiry', label: 'Document Expiry (60d)' },
  { key: 'fee_collection', label: 'Fee Collection' },
  { key: 'outstanding_fees', label: 'Outstanding Fees' },
  { key: 'refunds', label: 'Fee Refunds' },
  { key: 'incidents', label: 'Incidents' },
  { key: 'complaints', label: 'Complaints' },
  { key: 'gps_activity', label: 'GPS Activity' },
];

export function ReportsPage() {
  const [selectedType, setSelectedType] = useState('vehicle_master');
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [generatedAt, setGeneratedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ reportType: string; generatedAt: string; rows: Record<string, any>[] }>(
        `/api/reports/${selectedType}`
      );
      setRows(res.rows || []);
      setGeneratedAt(res.generatedAt);
    } catch (err: any) {
      setError(err.message || 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  }, [selectedType]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const columns: TableColumn<Record<string, any>>[] =
    rows.length > 0
      ? Object.keys(rows[0]).map((key) => ({
          key,
          label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          sortable: true,
          sortValue: (r) => r[key] ?? '',
          render: (r) => <span className="font-mono text-xs">{String(r[key] ?? '—')}</span>,
        }))
      : [{ key: 'empty', label: 'Report Data', render: () => <span className="text-xs text-slate-500">No rows</span> }];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Operational Analytics"
        subtitle="Live database-generated reports across all 22 operational categories with CSV, Excel, and PDF/Print export."
        actions={
          <div className="flex flex-wrap gap-2 no-print">
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => exportRowsToCsv(`university_transport_${selectedType}.csv`, rows)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => exportRowsToExcelXml(`university_transport_${selectedType}.xls`, selectedType, rows)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-3 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Export PDF
            </button>
          </div>
        }
      />

      {error && <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}

      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Select Report Dataset:</label>
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.key} value={rt.key}>
                {rt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="font-mono text-[11px] text-slate-500">
          Generated: {generatedAt ? new Date(generatedAt).toLocaleString() : '—'} · {rows.length} rows
        </div>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        loading={loading}
        pageSize={12}
        searchPlaceholder="Filter generated report rows..."
        searchKeys={(r) => Object.values(r).join(' ')}
        emptyTitle="No database records match this report"
        emptyDescription="Records will populate automatically once transactions exist for this report category."
      />
    </div>
  );
}
