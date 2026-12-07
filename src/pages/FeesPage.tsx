import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Plus, Printer, Receipt } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DataTable, FeedbackBanner, KpiCard, Modal, PageHeader, StatusText, TableColumn } from '../components/ui.tsx';
import { ModulePermission } from '../shared/types.ts';

export function FeesPage({ permission }: { permission: ModulePermission }) {
  const [tab, setTab] = useState<'ledger' | 'payments' | 'refunds'>('ledger');
  const [data, setData] = useState<{ fees: any[]; payments: any[]; refunds: any[] }>({ fees: [], payments: [], refunds: [] });
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [createFeeOpen, setCreateFeeOpen] = useState(false);
  const [feeForm, setFeeForm] = useState({
    person_type: 'Student',
    person_id: '',
    person_name: '',
    route_id: 'RTE-01',
    fee_basis: 'Route-wise',
    base_amount: 15000,
    concession_amount: 0,
    exemption_reason: '',
    due_date: '2026-12-20',
  });

  const [payModalFee, setPayModalFee] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    payment_method: 'Online Portal',
    transaction_ref: '',
    verified: true,
    notes: '',
  });

  const [receiptModal, setReceiptModal] = useState<any | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [feeRes, rts] = await Promise.all([
        apiFetch<{ fees: any[]; payments: any[]; refunds: any[] }>('/api/fees'),
        apiFetch<any[]>('/api/routes').catch(() => []),
      ]);
      setData(feeRes);
      setRoutes(rts);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const billed = data.fees.reduce((s, f) => s + Number(f.net_amount || 0), 0);
    const collected = data.fees.reduce((s, f) => s + Number(f.paid_amount || 0), 0);
    const outstanding = Math.max(0, billed - collected);
    return { billed, collected, outstanding };
  }, [data.fees]);

  const handleCreateFee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/fees', { method: 'POST', body: JSON.stringify(feeForm) });
      setFeedback({ type: 'success', message: 'Transport fee assessment created.' });
      setCreateFeeOpen(false);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalFee) return;
    try {
      const res = await apiFetch<any>(`/api/fees/${payModalFee.fee_id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payForm),
      });
      setFeedback({ type: 'success', message: `Verified payment recorded. Receipt: ${res.receipt_number}` });
      setPayModalFee(null);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const handleRefund = async (f: any) => {
    try {
      await apiFetch(`/api/fees/${f.fee_id}/refunds`, {
        method: 'POST',
        body: JSON.stringify({ amount: f.paid_amount, reason: 'Transport pass cancellation / adjustment' }),
      });
      setFeedback({ type: 'success', message: `Refund processed for ${f.person_name}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    }
  };

  const feeCols: TableColumn<any>[] = [
    {
      key: 'person',
      label: 'Passenger',
      render: (r) => (
        <div>
          <div className="text-xs font-semibold text-slate-900">{r.person_name}</div>
          <div className="font-mono text-[11px] text-slate-500">{r.person_id} · {r.person_type} · {r.fee_basis}</div>
        </div>
      ),
    },
    { key: 'route', label: 'Route', render: (r) => <span className="text-xs">{r.route_number || r.route_id}</span> },
    { key: 'net', label: 'Net Fee', align: 'right', render: (r) => <span className="font-mono text-xs">₹{Number(r.net_amount).toLocaleString()}</span> },
    { key: 'paid', label: 'Paid', align: 'right', render: (r) => <span className="font-mono text-xs text-emerald-700">₹{Number(r.paid_amount).toLocaleString()}</span> },
    {
      key: 'bal',
      label: 'Balance Due',
      align: 'right',
      render: (r) => <span className="font-mono text-xs font-semibold text-slate-900">₹{Math.max(0, r.net_amount - r.paid_amount).toLocaleString()}</span>,
    },
    { key: 'due', label: 'Due Date', render: (r) => <span className="font-mono text-xs">{r.due_date}</span> },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        permission.edit ? (
          <div className="flex gap-1.5">
            {r.net_amount > r.paid_amount && (
              <button
                type="button"
                onClick={() => {
                  setPayModalFee(r);
                  setPayForm({ amount: r.net_amount - r.paid_amount, payment_method: 'Online Portal', transaction_ref: '', verified: true, notes: '' });
                }}
                className="rounded bg-blue-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                Verify Payment
              </button>
            )}
            {permission.approve && r.paid_amount > 0 && r.status !== 'Refunded' && (
              <button type="button" onClick={() => handleRefund(r)} className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700">
                Refund
              </button>
            )}
          </div>
        ) : null,
    },
  ];

  const payCols: TableColumn<any>[] = [
    { key: 'receipt', label: 'Receipt No', render: (r) => <span className="font-mono text-xs font-semibold text-blue-700">{r.receipt_number}</span> },
    { key: 'person', label: 'ERP ID', render: (r) => <span className="font-mono text-xs">{r.person_id}</span> },
    { key: 'date', label: 'Date', render: (r) => <span className="font-mono text-xs">{r.payment_date}</span> },
    { key: 'method', label: 'Method & Ref', render: (r) => <span className="text-xs">{r.payment_method} · <span className="font-mono">{r.transaction_ref}</span></span> },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => <span className="font-mono text-xs font-semibold text-emerald-700">₹{Number(r.amount).toLocaleString()}</span> },
    { key: 'verified', label: 'Verified', render: (r) => <StatusText status={r.verified ? 'Verified' : 'Pending'} /> },
    {
      key: 'print',
      label: 'Receipt',
      render: (r) => (
        <button type="button" onClick={() => setReceiptModal(r)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
          <Receipt className="h-3.5 w-3.5" />
          View Receipt
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transport Fee & Reconciliation"
        subtitle="Route-wise, distance-wise, and semester transport fee billing with verified payment receipts and refunds."
        actions={
          permission.create && (
            <button
              type="button"
              onClick={() => setCreateFeeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2140] px-4 py-2 text-xs font-medium text-white hover:bg-[#162B50]"
            >
              <Plus className="h-4 w-4" />
              Assess Transport Fee
            </button>
          )
        }
      />

      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Total Net Billed" value={`₹${totals.billed.toLocaleString()}`} icon={CreditCard} tone="neutral" />
        <KpiCard label="Verified Collected" value={`₹${totals.collected.toLocaleString()}`} icon={Receipt} tone="green" />
        <KpiCard label="Outstanding Dues" value={`₹${totals.outstanding.toLocaleString()}`} icon={CreditCard} tone={totals.outstanding > 0 ? 'red' : 'green'} />
      </div>

      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button type="button" onClick={() => setTab('ledger')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Fee Ledger ({data.fees.length})
        </button>
        <button type="button" onClick={() => setTab('payments')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'payments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Verified Payments & Receipts ({data.payments.length})
        </button>
        <button type="button" onClick={() => setTab('refunds')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'refunds' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Refunds ({data.refunds.length})
        </button>
      </div>

      {tab === 'ledger' && (
        <DataTable data={data.fees} columns={feeCols} loading={loading} searchPlaceholder="Search student/faculty ID, name, status..." searchKeys={(r) => `${r.person_id} ${r.person_name} ${r.status}`} />
      )}
      {tab === 'payments' && (
        <DataTable data={data.payments} columns={payCols} loading={loading} searchPlaceholder="Search receipt no, transaction ref..." searchKeys={(r) => `${r.receipt_number} ${r.transaction_ref} ${r.person_id}`} />
      )}
      {tab === 'refunds' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-xs">
          {data.refunds.length === 0 ? (
            <p className="text-slate-500">No transport fee refunds processed.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.refunds.map((rf) => (
                <div key={rf.refund_id} className="flex justify-between py-2.5">
                  <span>{rf.refund_id} · {rf.person_id} · {rf.reason}</span>
                  <span className="font-mono font-semibold">₹{Number(rf.amount).toLocaleString()} ({rf.status})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={createFeeOpen} title="Create Transport Fee Record" onClose={() => setCreateFeeOpen(false)}>
        <form onSubmit={handleCreateFee} className="grid grid-cols-2 gap-3 text-xs">
          <select value={feeForm.person_type} onChange={(e) => setFeeForm({ ...feeForm, person_type: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Student</option>
            <option>Faculty</option>
          </select>
          <select value={feeForm.fee_basis} onChange={(e) => setFeeForm({ ...feeForm, fee_basis: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            <option>Route-wise</option>
            <option>Distance-wise</option>
            <option>Semester-wise</option>
            <option>Annual</option>
          </select>
          <input type="text" required placeholder="ERP Person ID *" value={feeForm.person_id} onChange={(e) => setFeeForm({ ...feeForm, person_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" required placeholder="Full Name *" value={feeForm.person_name} onChange={(e) => setFeeForm({ ...feeForm, person_name: e.target.value })} className="rounded border border-slate-200 px-3 py-2" />
          <select value={feeForm.route_id} onChange={(e) => setFeeForm({ ...feeForm, route_id: e.target.value })} className="rounded border border-slate-200 px-3 py-2">
            {routes.map((r) => (
              <option key={r.route_id} value={r.route_id}>{r.route_number} · {r.route_name}</option>
            ))}
          </select>
          <input type="date" value={feeForm.due_date} onChange={(e) => setFeeForm({ ...feeForm, due_date: e.target.value })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" required placeholder="Base Fee (₹)" value={feeForm.base_amount} onChange={(e) => setFeeForm({ ...feeForm, base_amount: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="number" placeholder="Concession / Subsidy (₹)" value={feeForm.concession_amount} onChange={(e) => setFeeForm({ ...feeForm, concession_amount: Number(e.target.value) })} className="rounded border border-slate-200 px-3 py-2 font-mono" />
          <input type="text" placeholder="Exemption / Concession Reason" value={feeForm.exemption_reason} onChange={(e) => setFeeForm({ ...feeForm, exemption_reason: e.target.value })} className="col-span-2 rounded border border-slate-200 px-3 py-2" />
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateFeeOpen(false)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-[#0F2140] px-4 py-2 font-medium text-white">Save Fee</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(payModalFee)} title={`Verify & Record Payment · ${payModalFee?.person_name}`} subtitle="Fee status only updates after a verified transaction reference is recorded." onClose={() => setPayModalFee(null)}>
        <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
          <input type="number" required min={1} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="w-full rounded border border-slate-200 px-3 py-2 font-mono" />
          <select value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2">
            <option>Online Portal</option>
            <option>UPI</option>
            <option>Bank Transfer</option>
            <option>Cheque</option>
            <option>Cash Counter</option>
          </select>
          <input type="text" required placeholder="Verified Transaction / Bank Ref *" value={payForm.transaction_ref} onChange={(e) => setPayForm({ ...payForm, transaction_ref: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2 font-mono" />
          <label className="flex items-center gap-2 text-slate-700">
            <input type="checkbox" checked={payForm.verified} onChange={(e) => setPayForm({ ...payForm, verified: e.target.checked })} />
            <span>Confirm payment verified in University Finance ledger</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModalFee(null)} className="rounded border border-slate-200 px-4 py-2">Cancel</button>
            <button type="submit" className="rounded bg-emerald-700 px-4 py-2 font-medium text-white">Issue Verified Receipt</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(receiptModal)} title="Official University Transport Fee Receipt" onClose={() => setReceiptModal(null)}>
        {receiptModal && (
          <div className="space-y-4 text-xs">
            <div className="rounded-md border border-slate-200 p-5 space-y-3">
              <div className="flex justify-between border-b border-slate-200 pb-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">University Transport Accounts</div>
                  <div className="text-slate-500">Official Verified Fee Receipt</div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-semibold text-blue-700">{receiptModal.receipt_number}</div>
                  <div className="text-slate-500">{receiptModal.payment_date}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-slate-500">ERP ID:</span> <span className="font-mono">{receiptModal.person_id}</span></div>
                <div><span className="text-slate-500">Fee Ledger:</span> <span className="font-mono">{receiptModal.fee_id}</span></div>
                <div><span className="text-slate-500">Method:</span> {receiptModal.payment_method}</div>
                <div><span className="text-slate-500">Txn Ref:</span> <span className="font-mono">{receiptModal.transaction_ref}</span></div>
                <div className="col-span-2 pt-2 border-t border-slate-100 flex justify-between text-sm font-semibold">
                  <span>Amount Paid & Verified</span>
                  <span className="font-mono text-emerald-700">₹{Number(receiptModal.amount).toLocaleString()}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded bg-[#0F2140] px-4 py-2 font-medium text-white">
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
