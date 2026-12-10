/**
 * Exact, zero-remainder smart bill splitter for Nomadix group expenses.
 * Supports 3 modes:
 *  - 'equal': Split equally across selected participants (distributes remainder cleanly)
 *  - 'exact': Custom ₫ amount per participant (validates sum === totalAmount)
 *  - 'itemized': Line items (individual or shared dishes) + proportional tax/tip
 */

export function parseCurrencyNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function computeSmartBillSplit({
  mode = 'equal',
  totalAmount = 0,
  participants = [],
  exactAmountsByUser = {},
  items = [],
  taxTipAmount = 0,
} = {}) {
  if (mode === 'equal') {
    const amount = Math.round(parseCurrencyNumber(totalAmount));
    const list = Array.isArray(participants) ? participants.filter(Boolean) : [];
    if (amount <= 0 || list.length === 0) {
      return {
        ok: false,
        mode: 'equal',
        totalAmount: amount,
        assignedAmount: 0,
        remainingAmount: amount,
        splits: [],
        error: 'Enter a valid amount and select at least one member.',
      };
    }

    const n = list.length;
    const base = Math.floor(amount / n);
    const rem = amount - base * n;
    const splits = list.map((userId, idx) => ({
      userId,
      splitAmount: idx >= n - rem ? base + 1 : base,
    }));

    return {
      ok: true,
      mode: 'equal',
      totalAmount: amount,
      assignedAmount: amount,
      remainingAmount: 0,
      splits,
      error: null,
    };
  }

  if (mode === 'exact') {
    const list = Array.isArray(participants) && participants.length > 0
      ? participants.filter(Boolean)
      : Object.keys(exactAmountsByUser || {});

    const splits = list
      .map((userId) => ({
        userId,
        splitAmount: Math.round(parseCurrencyNumber(exactAmountsByUser?.[userId])),
      }))
      .filter((s) => s.splitAmount > 0);

    const assignedAmount = splits.reduce((acc, s) => acc + s.splitAmount, 0);
    const parsedTotal = Math.round(parseCurrencyNumber(totalAmount));
    const effectiveTotal = parsedTotal > 0 ? parsedTotal : assignedAmount;
    const remainingAmount = effectiveTotal - assignedAmount;
    const isBalanced = effectiveTotal > 0 && Math.abs(remainingAmount) === 0 && splits.length > 0;

    return {
      ok: isBalanced,
      mode: 'exact',
      totalAmount: effectiveTotal,
      assignedAmount,
      remainingAmount,
      splits,
      error: isBalanced
        ? null
        : remainingAmount > 0
        ? `Remaining ${remainingAmount.toLocaleString()} ₫ unassigned`
        : remainingAmount < 0
        ? `Exceeds total by ${Math.abs(remainingAmount).toLocaleString()} ₫`
        : 'Enter each member’s share amount.',
    };
  }

  if (mode === 'itemized') {
    const rawByUser = new Map();
    let itemsSubtotal = 0;

    for (const item of Array.isArray(items) ? items : []) {
      const price = parseCurrencyNumber(item?.price);
      const assignees = Array.isArray(item?.assignedTo)
        ? item.assignedTo.filter(Boolean)
        : [];
      if (price <= 0 || assignees.length === 0) continue;

      itemsSubtotal += price;
      const perPerson = price / assignees.length;
      for (const uid of assignees) {
        rawByUser.set(uid, (rawByUser.get(uid) || 0) + perPerson);
      }
    }

    const extraTaxTip = Math.max(0, Math.round(parseCurrencyNumber(taxTipAmount)));
    const grandTotal = Math.round(itemsSubtotal + extraTaxTip);

    if (itemsSubtotal <= 0 || rawByUser.size === 0) {
      return {
        ok: false,
        mode: 'itemized',
        totalAmount: 0,
        assignedAmount: 0,
        remainingAmount: 0,
        splits: [],
        error: 'Add at least one item and assign it to one or more members.',
      };
    }

    const rawTotals = Array.from(rawByUser.entries()).map(([userId, sub]) => {
      const ratio = sub / itemsSubtotal;
      const exactVal = sub + extraTaxTip * ratio;
      const floored = Math.floor(exactVal);
      return { userId, floored, frac: exactVal - floored };
    });

    const floorSum = rawTotals.reduce((acc, r) => acc + r.floored, 0);
    const remainder = grandTotal - floorSum;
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

    const splits = rawTotals.map((r) => ({
      userId: r.userId,
      splitAmount: Math.max(0, r.floored + (bonusByUser.get(r.userId) || 0)),
    }));

    return {
      ok: true,
      mode: 'itemized',
      totalAmount: grandTotal,
      assignedAmount: grandTotal,
      remainingAmount: 0,
      splits,
      error: null,
    };
  }

  return {
    ok: false,
    mode,
    totalAmount: 0,
    assignedAmount: 0,
    remainingAmount: 0,
    splits: [],
    error: 'Unsupported split mode',
  };
}
