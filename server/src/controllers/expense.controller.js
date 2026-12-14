const expenseService = require('../services/expense.service');
const cloudinaryProvider = require('../providers/cloudinary.provider');

class ExpenseController {
  async createExpense(req, res, next) {
    try {
      const { tripId } = req.params;
      const payerId = req.body.payerId || req.body.paidBy || req.user.userId;
      const {
        title,
        amount,
        currency,
        category,
        receiptUrl,
        splitStrategy,
        notes,
        participants,
        customSplits,
        items,
        taxTipAmount,
      } = req.body;

      const resolvedSplitStrategy = String(splitStrategy || req.body.splitType || 'equal').toLowerCase();
      let resolvedParticipants = participants;
      let resolvedCustomSplits = customSplits;

      if (Array.isArray(req.body.splits) && req.body.splits.length > 0) {
        if (!resolvedParticipants || resolvedParticipants.length === 0) {
          resolvedParticipants = req.body.splits.map((s) => (typeof s === 'string' ? s : s.userId));
        }
        if (!resolvedCustomSplits || resolvedCustomSplits.length === 0) {
          resolvedCustomSplits = req.body.splits.map((s) => ({
            userId: s.userId || s,
            splitAmount: s.amount !== undefined ? s.amount : s.splitAmount,
            percentage: s.percentage,
          }));
        }
      }

      const expense = await expenseService.addExpense({
        tripId,
        payerId,
        title,
        amount,
        currency,
        category,
        receiptUrl,
        splitStrategy: resolvedSplitStrategy,
        notes,
        participants: resolvedParticipants,
        customSplits: resolvedCustomSplits,
        items,
        taxTipAmount,
      });

      return res.status(201).json({
        success: true,
        data: { expense },
      });
    } catch (err) {
      next(err);
    }
  }

  async getExpenses(req, res, next) {
    try {
      const { tripId } = req.params;
      const expenses = await expenseService.getTripExpenses(tripId);

      return res.status(200).json({
        success: true,
        data: { expenses },
      });
    } catch (err) {
      next(err);
    }
  }

  async uploadReceipt(req, res, next) {
    try {
      const { tripId } = req.params;
      const { image, fileName } = req.body;

      const result = await cloudinaryProvider.uploadReceipt({
        tripId,
        fileData: image,
        fileName,
      });

      return res.status(201).json({
        success: true,
        data: { receiptUrl: result.receiptUrl },
      });
    } catch (err) {
      next(err);
    }
  }

  async getSummary(req, res, next) {
    try {
      const { tripId } = req.params;
      const summary = await expenseService.getExpenseSummary(tripId);

      return res.status(200).json({
        success: true,
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  }

  async getSettlementPlan(req, res, next) {
    try {
      const { tripId } = req.params;
      const result = await expenseService.getSettlementPlan(tripId);

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getDebts(req, res, next) {
    try {
      const { tripId } = req.params;
      const summary = await expenseService.getExpenseSummary(tripId);
      const plan = await expenseService.getSettlementPlan(tripId);

      return res.status(200).json({
        success: true,
        data: {
          totalExpense: summary.totalTripExpense,
          memberBalances: summary.memberBalances,
          simplifiedSettlements: plan.settlementPlan,
          settlementPlan: plan.settlementPlan,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async recordSettlement(req, res, next) {
    try {
      const { tripId } = req.params;
      const { debtorId, creditorId, amount, currency, proofImageUrl } = req.body;

      const settlement = await expenseService.recordSettlement({
        tripId,
        debtorId,
        creditorId,
        amount,
        currency,
        proofImageUrl,
      });

      return res.status(201).json({
        success: true,
        data: { settlement },
      });
    } catch (err) {
      next(err);
    }
  }

  async confirmSettlement(req, res, next) {
    try {
      const { settlementId } = req.params;
      const { status } = req.body;

      const settlement = await expenseService.confirmSettlement({
        settlementId,
        status,
      });

      return res.status(200).json({
        success: true,
        data: { settlement },
      });
    } catch (err) {
      next(err);
    }
  }

  async exportExpenses(req, res, next) {
    try {
      const { tripId } = req.params;
      const format = req.query.format || 'csv';
      const exported = await expenseService.exportTripExpenses(tripId, format);

      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      return res.status(200).send(exported.content);
    } catch (err) {
      next(err);
    }
  }
}

module.exports = new ExpenseController();
