import React, { useEffect, useRef, useState } from 'react';
import {
  Wallet,
  Plus,
  Download,
  FileText,
  ArrowRight,
  CheckCircle2,
  Camera,
  X,
} from 'lucide-react';
import { TripItinerary } from '../../stores/itinerary.store';
import { useExpenseStore } from '../../stores/expense.store';
import { useAuthStore } from '../../stores/auth.store';
import { formatVND } from '../../utils/format';

interface Props {
  trip: TripItinerary;
  isViewerReadOnly: boolean;
}

type SplitMode = 'EQUAL' | 'EXACT' | 'ITEMIZED';

export default function ExpensesTab({ trip, isViewerReadOnly }: Props) {
  const authUser = useAuthStore((s) => s.user);
  const {
    expensesByTrip,
    balancesByTrip,
    fetchTripExpenses,
    addTripExpense,
    recordSettlement,
    exportTripExpenses,
  } = useExpenseStore();

  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('FOOD');
  const [payerId, setPayerId] = useState(authUser?.id || '');
  const [splitMode, setSplitMode] = useState<SplitMode>('EQUAL');
  const [exactShares, setExactShares] = useState<Record<string, string>>({});
  const [lineItems, setLineItems] = useState<{ label: string; amount: string; userId: string }[]>([
    { label: 'Main Dish', amount: '', userId: authUser?.id || '' },
  ]);
  const [receiptData, setReceiptData] = useState<string | null>(null);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetchTripExpenses(trip.id);
  }, [trip.id, fetchTripExpenses]);

  const expenses = expensesByTrip[trip.id] || [];
  const summary = balancesByTrip[trip.id] || {
    totalSpend: expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0),
    netBalances: [],
    settlements: [],
  };

  const members = (trip.collaborators || []).filter((c) => c.status !== 'DECLINED');
  const participantPool =
    members.length > 0
      ? members
      : [
          {
            userId: authUser?.id || 'me',
            fullName: authUser?.fullName || 'You',
            role: 'OWNER' as const,
            status: 'ACCEPTED' as const,
          },
        ];

  const handleReceiptPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setReceiptData(String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError(null);
    const numAmount =
      splitMode === 'ITEMIZED'
        ? lineItems.reduce((sum, li) => sum + Number(li.amount || 0), 0)
        : Number(amount || 0);
    if (!title.trim() || numAmount <= 0) {
      setExpenseError('Please enter a description and valid amount.');
      return;
    }

    const resolvedPayerId = payerId || authUser?.id || participantPool[0]?.userId;
    const payload: Record<string, unknown> = {
      title: title.trim(),
      amount: numAmount,
      currency: 'VND',
      category,
      splitStrategy: splitMode.toLowerCase(),
      splitType: splitMode,
      payerId: resolvedPayerId,
      paidByUserId: resolvedPayerId,
      ...(receiptData ? { receiptFileData: receiptData } : {}),
    };

    if (splitMode === 'EQUAL') {
      payload.participants = participantPool.map((m) => m.userId);
    } else if (splitMode === 'EXACT') {
      payload.participants = participantPool.map((m) => m.userId);
      payload.customSplits = participantPool.map((m) => ({
        userId: m.userId,
        splitAmount: Number(exactShares[m.userId] || 0),
      }));
      payload.splits = participantPool.map((m) => ({
        userId: m.userId,
        amount: Number(exactShares[m.userId] || 0),
      }));
    } else {
      payload.participants = participantPool.map((m) => m.userId);
      payload.items = lineItems
        .filter((li) => Number(li.amount || 0) > 0)
        .map((li) => ({
          name: li.label || 'Item',
          amount: Number(li.amount || 0),
          assignedUserIds: [li.userId || participantPool[0].userId],
        }));
    }

    setSubmitting(true);
    const result = await addTripExpense(trip.id, payload);
    setSubmitting(false);
    const isOk = typeof result === 'boolean' ? result : Boolean(result?.ok);
    if (isOk) {
      setTitle('');
      setAmount('');
      setExactShares({});
      setReceiptData(null);
      setExpenseError(null);
      setAddOpen(false);
    } else {
      const errMsg =
        typeof result === 'object' && result?.error
          ? result.error
          : 'Could not save expense. Please verify split amounts match the total.';
      setExpenseError(errMsg);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Summary & Export Bar */}
      <div className="nx-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0B7A75]/15 text-[#0B7A75] flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Total Squad Spend
            </div>
            <div className="font-mono text-2xl font-extrabold text-[#0B7A75] dark:text-emerald-400">
              {formatVND(summary.totalSpend)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="web-export-csv-btn"
            onClick={() => exportTripExpenses(trip.id, 'csv')}
            className="h-9 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-extrabold inline-flex items-center gap-1.5 hover:border-[#0B7A75]"
          >
            <Download className="w-3.5 h-3.5 text-[#0B7A75]" /> Export CSV
          </button>
          <button
            type="button"
            data-testid="web-export-html-btn"
            onClick={() => exportTripExpenses(trip.id, 'html')}
            className="h-9 px-3.5 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-extrabold inline-flex items-center gap-1.5 hover:border-[#0B7A75]"
          >
            <FileText className="w-3.5 h-3.5 text-[#0B7A75]" /> Export Report
          </button>
          {!isViewerReadOnly && (
            <button
              type="button"
              data-testid="web-add-expense-btn"
              onClick={() => setAddOpen(true)}
              className="h-9 px-4 rounded-xl bg-[#0B7A75] hover:bg-[#096460] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Expense
            </button>
          )}
        </div>
      </div>

      {/* Greedy Minimum Cash-Flow Settlements */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 nx-card p-5 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B7A75]">
            Greedy Settle-Up Plan (Min Transfers)
          </h3>
          {summary.settlements.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              All squad balances are settled! Zero pending transfers.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.settlements.map((s, idx) => (
                <div
                  key={`${s.fromUserId}-${s.toUserId}-${idx}`}
                  className="p-3.5 rounded-2xl bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-between gap-2"
                >
                  <div className="text-xs">
                    <div className="font-extrabold flex items-center gap-1.5 flex-wrap">
                      <span>{s.fromName}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#0B7A75]" />
                      <span>{s.toName}</span>
                    </div>
                    <div className="font-mono text-sm font-black text-[#0B7A75] mt-0.5">
                      {formatVND(s.amount)}
                    </div>
                  </div>
                  {!isViewerReadOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        recordSettlement(trip.id, {
                          fromUserId: s.fromUserId,
                          toUserId: s.toUserId,
                          amount: s.amount,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#0E1B2C] text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Settle
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ledger */}
        <div className="lg:col-span-7 nx-card p-5 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Expense Ledger ({expenses.length})
          </h3>
          {expenses.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No shared bills logged yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="p-3.5 rounded-2xl border border-[#E3E6E0] dark:border-[#2A2D35] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold truncate">{exp.title}</div>
                    <div className="text-[11px] text-slate-500">
                      Paid by <strong>{exp.paidByName || 'Member'}</strong> ·{' '}
                      {exp.category || 'GENERAL'} · {exp.splitType || 'EQUAL'}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-extrabold text-[#0E1B2C] dark:text-white shrink-0">
                    {formatVND(exp.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3-Mode Split Add Expense Modal */}
      {addOpen && !isViewerReadOnly && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleSubmitExpense}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto nx-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold">Log Shared Bill</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#2A2D35] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 3 Split Mode Selector */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F5F6F2] dark:bg-[#121316]">
              <button
                type="button"
                data-testid="web-split-mode-equal"
                onClick={() => setSplitMode('EQUAL')}
                className={`py-2 rounded-lg text-xs font-extrabold ${
                  splitMode === 'EQUAL' ? 'bg-[#0E1B2C] text-white' : 'text-slate-500'
                }`}
              >
                Equal
              </button>
              <button
                type="button"
                data-testid="web-split-mode-exact"
                onClick={() => setSplitMode('EXACT')}
                className={`py-2 rounded-lg text-xs font-extrabold ${
                  splitMode === 'EXACT' ? 'bg-[#0E1B2C] text-white' : 'text-slate-500'
                }`}
              >
                By Amount
              </button>
              <button
                type="button"
                data-testid="web-split-mode-itemized"
                onClick={() => setSplitMode('ITEMIZED')}
                className={`py-2 rounded-lg text-xs font-extrabold ${
                  splitMode === 'ITEMIZED' ? 'bg-[#0E1B2C] text-white' : 'text-slate-500'
                }`}
              >
                By Items
              </button>
            </div>

            {expenseError && (
              <div
                data-testid="web-expense-error-banner"
                className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 text-xs font-bold text-[#B91C1C] dark:text-red-300"
              >
                {expenseError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Description</label>
                <input
                  type="text"
                  data-testid="web-expense-title-input"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Seafood Dinner"
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
                >
                  <option value="FOOD">Food &amp; Dining</option>
                  <option value="TRANSPORT">Transport</option>
                  <option value="STAY">Accommodation</option>
                  <option value="ACTIVITY">Tickets &amp; Activities</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Paid By</label>
              <select
                value={payerId || authUser?.id || participantPool[0]?.userId || ''}
                onChange={(e) => setPayerId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs font-bold"
              >
                {participantPool.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName || 'Squad Member'}
                  </option>
                ))}
              </select>
            </div>

            {splitMode !== 'ITEMIZED' && (
              <div>
                <label className="block text-xs font-bold mb-1">Total Amount (VND)</label>
                <input
                  type="number"
                  data-testid="web-expense-amount-input"
                  required
                  min={1000}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1200000"
                  className="w-full h-10 px-3 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] font-mono text-sm font-bold"
                />
              </div>
            )}

            {splitMode === 'EXACT' && (
              <div className="space-y-2">
                {participantPool.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold">{m.fullName || 'Member'}</span>
                    <input
                      type="number"
                      value={exactShares[m.userId] || ''}
                      onChange={(e) =>
                        setExactShares((prev) => ({ ...prev, [m.userId]: e.target.value }))
                      }
                      placeholder="Amount VND"
                      className="w-36 h-9 px-2.5 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] font-mono"
                    />
                  </div>
                ))}
              </div>
            )}

            {splitMode === 'ITEMIZED' && (
              <div className="space-y-2">
                {lineItems.map((li, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={li.label}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                        )
                      }
                      placeholder="Dish / Drink"
                      className="h-9 px-2.5 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
                    />
                    <input
                      type="number"
                      value={li.amount}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x))
                        )
                      }
                      placeholder="VND"
                      className="h-9 px-2.5 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] font-mono text-xs"
                    />
                    <select
                      value={li.userId}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, userId: e.target.value } : x))
                        )
                      }
                      className="h-9 px-2 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] bg-[#F5F6F2] dark:bg-[#121316] text-xs"
                    >
                      {participantPool.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.fullName || 'Member'}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      { label: '', amount: '', userId: participantPool[0].userId },
                    ])
                  }
                  className="text-xs font-extrabold text-[#0B7A75]"
                >
                  + Add Line Item
                </button>
              </div>
            )}

            {/* Receipt R2 Upload */}
            <div className="flex items-center justify-between pt-1">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleReceiptPick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[#0B7A75]" />
                {receiptData ? 'Receipt Attached ✓' : 'Attach Receipt Photo'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 h-10 rounded-xl bg-[#0B7A75] hover:bg-[#096460] disabled:opacity-60 text-white text-xs font-extrabold"
              >
                {submitting ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
