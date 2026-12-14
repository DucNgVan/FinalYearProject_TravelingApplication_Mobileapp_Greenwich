const expenseRepository = require('../repositories/expense.repository');
const itineraryRepository = require('../repositories/itinerary.repository');
const { simplifyDebts } = require('../utils/debt.util');
const { emitTripUpdate } = require('../realtime/chat.socket');

async function notifyTripExpenseChange(tripId, actorUserId = null) {
  if (!tripId) return;
  try {
    const trip = await itineraryRepository.findById(tripId);
    const participantIds = (trip?.collaborators || [])
      .filter((c) => c && c.userId && c.status !== 'DECLINED')
      .map((c) => String(c.userId));
    emitTripUpdate({
      tripId,
      eventType: 'EXPENSE_UPDATED',
      participantIds,
      actorUserId,
    });
  } catch (_) {}
}

class ExpenseService {
  calculateSplits({
    amount,
    splitStrategy = 'equal',
    participants = [],
    customSplits = [],
    items = [],
    taxTipAmount = 0,
  }) {
    const numAmount = Number(amount);

    if (splitStrategy === 'itemized') {
      if (!Array.isArray(items) || items.length === 0) {
        const err = new Error('At least one line item is required for itemized split strategy');
        err.statusCode = 422;
        err.code = 'EXPENSE_SPLIT_MISMATCH';
        throw err;
      }

      const rawSubtotalByUser = new Map();
      let itemsSubtotal = 0;

      for (const item of items) {
        const price = Number(item?.price || 0);
        const assignees = Array.isArray(item?.assignedTo)
          ? item.assignedTo.filter(Boolean)
          : [];
        if (price <= 0 || assignees.length === 0) continue;

        itemsSubtotal += price;
        const perPerson = price / assignees.length;
        for (const uid of assignees) {
          rawSubtotalByUser.set(uid, (rawSubtotalByUser.get(uid) || 0) + perPerson);
        }
      }

      if (itemsSubtotal <= 0 || rawSubtotalByUser.size === 0) {
        const err = new Error('Itemized bill must assign at least one positive-price item to a member');
        err.statusCode = 422;
        err.code = 'EXPENSE_SPLIT_MISMATCH';
        throw err;
      }

      const extraTaxTip = Math.max(0, Number(taxTipAmount || 0));
      const targetTotal =
        Number.isFinite(numAmount) && numAmount > 0
          ? Math.round(numAmount)
          : Math.round(itemsSubtotal + extraTaxTip);

      // Distribute tax/tip proportionally to each member's consumed subtotal, with exact remainder reconciliation
      const entries = Array.from(rawSubtotalByUser.entries());
      const rawTotals = entries.map(([userId, sub]) => {
        const shareRatio = sub / itemsSubtotal;
        const exactVal = sub + extraTaxTip * shareRatio;
        const floored = Math.floor(exactVal);
        return { userId, floored, frac: exactVal - floored };
      });

      const currentSum = rawTotals.reduce((acc, r) => acc + r.floored, 0);
      let remainder = targetTotal - currentSum;

      // Largest-remainder method guarantees sum === targetTotal with zero floating-point drift
      const ranked = [...rawTotals].sort((a, b) => b.frac - a.frac);
      const bonusByUser = new Map();
      if (remainder > 0) {
        for (let i = 0; i < remainder; i += 1) {
          const target = ranked[i % ranked.length];
          bonusByUser.set(target.userId, (bonusByUser.get(target.userId) || 0) + 1);
        }
      } else if (remainder < 0) {
        const rev = [...rawTotals].sort((a, b) => a.frac - b.frac);
        for (let i = 0; i < Math.abs(remainder); i += 1) {
          const target = rev[i % rev.length];
          bonusByUser.set(target.userId, (bonusByUser.get(target.userId) || 0) - 1);
        }
      }

      return rawTotals.map((r) => ({
        userId: r.userId,
        splitAmount: Math.max(0, r.floored + (bonusByUser.get(r.userId) || 0)),
      }));
    }

    if (splitStrategy === 'equal') {
      if (!participants || participants.length === 0) {
        throw new Error('Participants array is required for equal split strategy');
      }

      const n = participants.length;
      const base = Math.floor(numAmount / n);
      const remainder = numAmount - base * n;

      // Distribute remainder cents/dong cleanly across the last members to avoid floating errors
      return participants.map((userId, index) => {
        const isRemainderBeneficiary = index >= n - remainder;
        const splitAmount = isRemainderBeneficiary ? base + 1 : base;
        return {
          userId,
          splitAmount,
        };
      });
    }

    if (splitStrategy === 'exact') {
      const totalSplit = customSplits.reduce((acc, s) => acc + Number(s.splitAmount || 0), 0);
      if (Math.abs(totalSplit - numAmount) > 0.01) {
        const err = new Error(
          `Sum of split amounts (${totalSplit}) does not match expense amount (${numAmount})`
        );
        err.statusCode = 422;
        err.code = 'EXPENSE_SPLIT_MISMATCH';
        throw err;
      }

      return customSplits.map((s) => ({
        userId: s.userId,
        splitAmount: Number(s.splitAmount),
      }));
    }

    if (splitStrategy === 'percentage') {
      const totalPercentage = customSplits.reduce((acc, s) => acc + Number(s.percentage || 0), 0);
      if (Math.abs(totalPercentage - 100) > 0.01) {
        const err = new Error(
          `Sum of percentage splits (${totalPercentage}%) must equal 100%`
        );
        err.statusCode = 422;
        err.code = 'EXPENSE_SPLIT_MISMATCH';
        throw err;
      }

      return customSplits.map((s) => ({
        userId: s.userId,
        splitAmount: Math.round(numAmount * (Number(s.percentage) / 100)),
        percentage: Number(s.percentage),
      }));
    }

    return customSplits;
  }

  async addExpense({
    tripId,
    payerId,
    title,
    amount,
    currency = 'VND',
    category = 'other',
    receiptUrl = null,
    splitStrategy = 'equal',
    notes = null,
    participants = [],
    customSplits = [],
    items = [],
    taxTipAmount = 0,
  }) {
    const splits = this.calculateSplits({
      amount,
      splitStrategy,
      participants,
      customSplits,
      items,
      taxTipAmount,
    });

    const computedAmount =
      splitStrategy === 'itemized' && (!amount || Number(amount) <= 0)
        ? splits.reduce((acc, s) => acc + Number(s.splitAmount || 0), 0)
        : amount;

    const created = await expenseRepository.createExpense({
      tripId,
      payerId,
      title,
      amount: computedAmount,
      currency,
      category,
      receiptUrl,
      splitStrategy,
      notes,
      splits,
    });
    await notifyTripExpenseChange(tripId, payerId);
    return created;
  }

  async getTripExpenses(tripId) {
    return await expenseRepository.findExpensesByTrip(tripId);
  }

  async getExpenseSummary(tripId) {
    const expenses = await expenseRepository.findExpensesByTrip(tripId);
    const settlements = await expenseRepository.findSettlementsByTrip(tripId);
    const itinerary = await itineraryRepository.findById(tripId);

    const membersMap = new Map();

    // 1. Seed members from itinerary collaborators
    if (itinerary && itinerary.collaborators) {
      for (const col of itinerary.collaborators) {
        membersMap.set(col.userId, {
          userId: col.userId,
          totalPaid: 0,
          totalOwed: 0,
          netBalance: 0,
        });
      }
    }

    // 2. Aggregate expenses
    let totalTripExpense = 0;
    for (const exp of expenses) {
      totalTripExpense += Number(exp.amount);

      if (!membersMap.has(exp.payerId)) {
        membersMap.set(exp.payerId, {
          userId: exp.payerId,
          totalPaid: 0,
          totalOwed: 0,
          netBalance: 0,
        });
      }
      const payer = membersMap.get(exp.payerId);
      payer.totalPaid += Number(exp.amount);

      for (const split of exp.splits || []) {
        if (!membersMap.has(split.userId)) {
          membersMap.set(split.userId, {
            userId: split.userId,
            totalPaid: 0,
            totalOwed: 0,
            netBalance: 0,
          });
        }
        const member = membersMap.get(split.userId);
        member.totalOwed += Number(split.splitAmount);
      }
    }

    // 3. Apply confirmed settlements to adjust balances
    for (const s of settlements) {
      if (s.status === 'confirmed') {
        if (!membersMap.has(s.debtorId)) {
          membersMap.set(s.debtorId, { userId: s.debtorId, totalPaid: 0, totalOwed: 0, netBalance: 0 });
        }
        if (!membersMap.has(s.creditorId)) {
          membersMap.set(s.creditorId, { userId: s.creditorId, totalPaid: 0, totalOwed: 0, netBalance: 0 });
        }
        const debtor = membersMap.get(s.debtorId);
        const creditor = membersMap.get(s.creditorId);
        debtor.totalPaid += Number(s.amount);
        creditor.totalOwed += Number(s.amount);
      }
    }

    // 4. Compute Net Balances
    const memberBalances = Array.from(membersMap.values()).map((m) => {
      const net = m.totalPaid - m.totalOwed;
      return {
        userId: m.userId,
        totalPaid: m.totalPaid,
        totalOwed: m.totalOwed,
        netBalance: net,
      };
    });

    return {
      totalTripExpense,
      memberBalances,
    };
  }

  async getSettlementPlan(tripId) {
    const summary = await this.getExpenseSummary(tripId);
    const balances = summary.memberBalances.map((b) => ({
      userId: b.userId,
      netBalance: b.netBalance,
    }));

    const settlementPlan = simplifyDebts(balances);
    return { settlementPlan };
  }

  async recordSettlement({ tripId, debtorId, creditorId, amount, currency = 'VND', proofImageUrl }) {
    const created = await expenseRepository.createSettlement({
      tripId,
      debtorId,
      creditorId,
      amount,
      currency,
      status: 'pending',
      proofImageUrl,
    });
    await notifyTripExpenseChange(tripId, debtorId);
    return created;
  }

  async confirmSettlement({ settlementId, status = 'confirmed' }) {
    const updated = await expenseRepository.updateSettlement(settlementId, {
      status,
      settledAt: status === 'confirmed' ? new Date() : null,
    });
    if (updated?.tripId || updated?.trip_id) {
      await notifyTripExpenseChange(updated.tripId || updated.trip_id);
    }
    return updated;
  }

  _escapeCsvCell(value) {
    let str = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  _escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async exportTripExpenses(tripId, format = 'csv') {
    const normalizedFormat = String(format || 'csv').trim().toLowerCase();
    if (normalizedFormat !== 'csv' && normalizedFormat !== 'html') {
      const err = new Error(`Unsupported export format: ${format}. Allowed formats: csv, html`);
      err.code = 'UNSUPPORTED_EXPORT_FORMAT';
      err.statusCode = 400;
      throw err;
    }

    const expenses = await this.getTripExpenses(tripId);
    const summary = await this.getExpenseSummary(tripId);
    const { settlementPlan } = await this.getSettlementPlan(tripId);
    const itinerary = await itineraryRepository.findById(tripId);
    const tripTitle = itinerary?.title || `Trip ${tripId}`;
    const generatedAt = new Date().toISOString();

    if (normalizedFormat === 'csv') {
      const lines = [];
      lines.push('Title,Category,Payer,Amount,Currency,Split Strategy,Created At');
      for (const exp of expenses) {
        lines.push(
          [
            this._escapeCsvCell(exp.title),
            this._escapeCsvCell(exp.category || 'other'),
            this._escapeCsvCell(exp.payerId),
            this._escapeCsvCell(Number(exp.amount || 0)),
            this._escapeCsvCell(exp.currency || 'VND'),
            this._escapeCsvCell(exp.splitStrategy || 'equal'),
            this._escapeCsvCell(exp.createdAt || ''),
          ].join(',')
        );
      }

      lines.push('');
      lines.push('MEMBER BALANCES');
      lines.push('Member,Total Paid,Total Share,Net Balance');
      for (const b of summary.memberBalances || []) {
        lines.push(
          [
            this._escapeCsvCell(b.userId),
            this._escapeCsvCell(Number(b.totalPaid || 0)),
            this._escapeCsvCell(Number(b.totalOwed || 0)),
            this._escapeCsvCell(Number(b.netBalance || 0)),
          ].join(',')
        );
      }

      lines.push('');
      lines.push('SETTLEMENT PLAN');
      lines.push('From Debtor,To Creditor,Amount');
      for (const tx of settlementPlan || []) {
        lines.push(
          [
            this._escapeCsvCell(tx.fromUserId),
            this._escapeCsvCell(tx.toUserId),
            this._escapeCsvCell(Number(tx.amount || 0)),
          ].join(',')
        );
      }

      return {
        format: 'csv',
        contentType: 'text/csv; charset=utf-8',
        filename: `nomadix-expenses-${tripId}.csv`,
        content: lines.join('\n'),
      };
    }

    const formatNum = (val) => Number(val || 0).toLocaleString('en-US');
    const expenseRowsHtml = expenses
      .map(
        (exp) => `<tr>
          <td>${this._escapeHtml(exp.title)}</td>
          <td>${this._escapeHtml(exp.category || 'other')}</td>
          <td>${this._escapeHtml(exp.payerId)}</td>
          <td style="text-align:right;font-weight:600">${formatNum(exp.amount)} ${this._escapeHtml(exp.currency || 'VND')}</td>
          <td>${this._escapeHtml(exp.splitStrategy || 'equal')}</td>
        </tr>`
      )
      .join('');

    const balanceRowsHtml = (summary.memberBalances || [])
      .map(
        (b) => `<tr>
          <td>${this._escapeHtml(b.userId)}</td>
          <td style="text-align:right">${formatNum(b.totalPaid)}</td>
          <td style="text-align:right">${formatNum(b.totalOwed)}</td>
          <td style="text-align:right;font-weight:700;color:${b.netBalance >= 0 ? '#15803D' : '#DC2626'}">${b.netBalance >= 0 ? '+' : ''}${formatNum(b.netBalance)}</td>
        </tr>`
      )
      .join('');

    const settlementRowsHtml =
      (settlementPlan || []).length > 0
        ? settlementPlan
            .map(
              (tx) => `<tr>
                <td>${this._escapeHtml(tx.fromUserId)}</td>
                <td>&rarr;</td>
                <td>${this._escapeHtml(tx.toUserId)}</td>
                <td style="text-align:right;font-weight:700">${formatNum(tx.amount)} VND</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="4" style="text-align:center;color:#64748B">All squad balances are settled.</td></tr>';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Nomadix Expense Report — ${this._escapeHtml(tripTitle)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; background: #F8FAFC; margin: 0; padding: 32px; }
    .sheet { max-width: 820px; margin: 0 auto; background: #FFFFFF; border-radius: 16px; padding: 32px; border: 1px solid #E2E8F0; }
    .header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #0E1B2C; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 22px; color: #0E1B2C; }
    .total { font-size: 24px; font-weight: 800; color: #0E1B2C; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.8px; color: #475569; margin: 24px 0 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #E2E8F0; text-align: left; }
    th { background: #F1F5F9; color: #334155; font-weight: 700; }
    .meta { font-size: 12px; color: #64748B; margin-top: 24px; text-align: right; }
    @media print { body { background: #FFF; padding: 0; } .sheet { border: none; padding: 16px; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>Nomadix · Group Expense Report</h1>
        <div style="color:#64748B;font-size:13px;margin-top:4px">${this._escapeHtml(tripTitle)} (${this._escapeHtml(tripId)})</div>
      </div>
      <div class="total">${formatNum(summary.totalTripExpense)} VND</div>
    </div>
    <h2>Expenses (${expenses.length})</h2>
    <table>
      <thead><tr><th>Title</th><th>Category</th><th>Payer</th><th style="text-align:right">Amount</th><th>Split</th></tr></thead>
      <tbody>${expenseRowsHtml || '<tr><td colspan="5" style="text-align:center;color:#64748B">No expenses recorded.</td></tr>'}</tbody>
    </table>
    <h2>Member Net Balances</h2>
    <table>
      <thead><tr><th>Member</th><th style="text-align:right">Paid</th><th style="text-align:right">Share</th><th style="text-align:right">Net Balance</th></tr></thead>
      <tbody>${balanceRowsHtml}</tbody>
    </table>
    <h2>Optimal Settlement Plan (Greedy O(N log N))</h2>
    <table>
      <thead><tr><th>Debtor</th><th></th><th>Creditor</th><th style="text-align:right">Transfer Amount</th></tr></thead>
      <tbody>${settlementRowsHtml}</tbody>
    </table>
    <div class="meta">Generated by Nomadix Privacy-First Travel Platform · ${this._escapeHtml(generatedAt)}</div>
  </div>
</body>
</html>`;

    return {
      format: 'html',
      contentType: 'text/html; charset=utf-8',
      filename: `nomadix-expenses-${tripId}.html`,
      content: html,
    };
  }
}

module.exports = new ExpenseService();
