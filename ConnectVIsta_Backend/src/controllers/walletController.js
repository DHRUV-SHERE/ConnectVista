const ServiceProvider = require('../models/ServiceProvider');
const WalletTransaction = require('../models/WalletTransaction');
const PayoutRequest = require('../models/PayoutRequest');
const GlobalSettings = require('../models/GlobalSettings');
const paymentService = require('../services/paymentService');
const logger = require('../utils/logger');
const { createNotification, notifyAdmins } = require('../services/notificationService');

// Get wallet balance and transactions
exports.getWalletDetails = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id })
      .select('walletBalance pendingEarnings bankDetails')
      .lean();
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    const transactions = await WalletTransaction.find({ providerId: provider._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.status(200).json({
      success: true,
      data: {
        walletBalance: provider.walletBalance,
        pendingEarnings: provider.pendingEarnings,
        bankDetails: provider.bankDetails,
        transactions
      }
    });
  } catch (error) {
    logger.error('Wallet controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Step 1: Create Razorpay order for wallet top-up
exports.createTopupOrder = async (req, res) => {
  try {
    const amount = Math.round(Number(req.body.amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000) {
      return res.status(400).json({ success: false, message: 'Amount must be between 1 and 100000' });
    }

    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id');
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    const order = await paymentService.createOrder({
      userId: req.user.id,
      type: 'wallet_topup',
      amount,
      receipt: `tp_${provider._id.toString().slice(-10)}_${Date.now().toString(36)}`,
      notes: { providerId: provider._id.toString(), type: 'wallet_topup' }
    });

    res.json({
      success: true,
      data: {
        orderId: order.id,
        amount,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID
      }
    });
  } catch (error) {
    logger.error('Create topup order error', { error: error.message });
    res.status(500).json({ success: false, message: 'Could not create payment order' });
  }
};

// Step 2: Verify Razorpay payment and credit wallet (idempotent - a payment is credited once)
exports.topUpWallet = async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    const outcome = await paymentService.verifyAndFulfil({
      userId: req.user.id,
      type: 'wallet_topup',
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });
    if (outcome.error) {
      return res.status(outcome.error.status).json({ success: false, message: outcome.error.message });
    }

    if (outcome.alreadyProcessed) {
      const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('walletBalance').lean();
      return res.status(200).json({
        success: true,
        message: 'Payment already credited',
        data: { newBalance: provider?.walletBalance }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Wallet topped up successfully',
      data: outcome.result
    });
  } catch (error) {
    logger.error('Wallet top-up error', { error: error.message });
    res.status(500).json({ success: false, message: 'Payment verification failed' });
  }
};

// Update Bank Details
exports.updateBankDetails = async (req, res) => {
  try {
    const { accountHolder, accountNumber, bankName, ifscCode } = req.body;
    
    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    provider.bankDetails = { accountHolder, accountNumber, bankName, ifscCode };
    await provider.save();

    res.status(200).json({
      success: true,
      message: 'Bank details updated successfully'
    });
  } catch (error) {
    logger.error('Wallet controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Manual Payout Request
exports.requestPayout = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id });
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }

    if (provider.pendingEarnings <= 0) {
      return res.status(400).json({ success: false, message: 'No pending earnings to withdraw' });
    }

    if (!provider.bankDetails || !provider.bankDetails.accountNumber) {
      return res.status(400).json({ success: false, message: 'Please update bank details first' });
    }

    // Get global settings for min payout
    const settings = (await GlobalSettings.findOne().lean()) || { minPayoutAmount: 500 };
    const minPayoutAmount = settings.minPayoutAmount || 500;

    // Optional partial withdrawal: body.amount in [minPayoutAmount, pendingEarnings]; default = everything pending
    const requested = req.body && req.body.amount !== undefined ? Math.round(Number(req.body.amount) * 100) / 100 : null;
    if (requested !== null && (!Number.isFinite(requested) || requested <= 0)) {
      return res.status(400).json({ success: false, message: 'Amount must be a positive number', errors: [{ field: 'amount', message: 'Amount must be a positive number' }] });
    }
    if (requested !== null && requested > provider.pendingEarnings) {
      const message = `Amount cannot exceed your pending earnings of ₹${provider.pendingEarnings.toFixed(2)}`;
      return res.status(400).json({ success: false, message, errors: [{ field: 'amount', message }] });
    }
    const wanted = requested !== null ? requested : provider.pendingEarnings;

    if (wanted < minPayoutAmount) {
      const message = requested !== null
        ? `Minimum payout amount is ₹${minPayoutAmount}`
        : `Minimum payout amount is ₹${minPayoutAmount}. Current pending: ₹${provider.pendingEarnings.toFixed(2)}`;
      return res.status(400).json({ success: false, message, ...(requested !== null ? { errors: [{ field: 'amount', message }] } : {}) });
    }

    // Atomically reserve exactly the amount we read ($inc, not $set 0, so earnings that arrive
    // meanwhile are kept). The filter makes concurrent requests safe: only funds that exist are reserved.
    const amount = wanted;
    const reserved = await ServiceProvider.findOneAndUpdate(
      { _id: provider._id, pendingEarnings: { $gte: amount } },
      { $inc: { pendingEarnings: -amount } },
      { new: true }
    );
    if (!reserved) {
      return res.status(409).json({ success: false, message: 'Payout already requested or balance changed' });
    }

    // From here on any failure must give the reserved funds back and leave no half-created records
    let payout;
    try {
      payout = await PayoutRequest.create({
        providerId: provider._id,
        amount,
        bankDetails: provider.bankDetails,
        status: 'pending'
      });

      await WalletTransaction.create({
        providerId: provider._id,
        type: 'payout',
        amount: -amount,
        balanceAfter: provider.walletBalance, // Payout comes from pendingEarnings, not walletBalance
        description: `Payout request created for ₹${amount}`
      });
    } catch (err) {
      await ServiceProvider.updateOne({ _id: provider._id }, { $inc: { pendingEarnings: amount } });
      if (payout) await PayoutRequest.deleteOne({ _id: payout._id });
      throw err;
    }

    // Visible to admins (queue + bell) and confirmed to the provider; never throws
    await notifyAdmins({
      title: 'New payout request',
      message: `${provider.businessName || provider.name || 'A provider'} requested a payout of Rs ${amount}.`,
      type: 'info',
      actionUrl: '/admin/payouts',
      metadata: { kind: 'payout_requested', payoutId: payout._id }
    });
    await createNotification({
      userId: req.user.id,
      title: 'Payout requested',
      message: `Your payout request of Rs ${amount} was submitted. You will be notified when it is processed.`,
      category: 'payment',
      type: 'info',
      actionUrl: '/service-provider/wallet',
      metadata: { kind: 'payout_requested', payoutId: payout._id }
    });

    res.status(200).json({
      success: true,
      message: 'Payout request submitted successfully',
      data: payout
    });
  } catch (error) {
    logger.error('Wallet controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// The provider's own payout requests (newest first, latest 50)
exports.listMyPayouts = async (req, res) => {
  try {
    const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
    if (!provider) {
      return res.status(404).json({ success: false, message: 'Provider not found' });
    }
    const payouts = await PayoutRequest.find({ providerId: provider._id })
      .select('amount status bankDetails.bankName bankDetails.accountNumber payoutDate transactionReference remarks processedAt createdAt')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const data = payouts.map((p) => ({
      ...p,
      bankDetails: p.bankDetails
        ? { bankName: p.bankDetails.bankName, accountLast4: String(p.bankDetails.accountNumber || '').slice(-4) }
        : undefined
    }));
    res.json({ success: true, data });
  } catch (error) {
    logger.error('List payouts error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
