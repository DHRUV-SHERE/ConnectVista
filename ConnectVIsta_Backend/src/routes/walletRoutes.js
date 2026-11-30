const express = require('express');
const router = express.Router();
const walletController = require('../controllers/walletController');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validate');
const { paymentLimiter } = require('../middleware/security');

router.get('/details', auth(['provider']), walletController.getWalletDetails);
router.post('/create-topup-order', paymentLimiter, auth(['provider']), validate(schemas.topupOrder), walletController.createTopupOrder);
router.post('/topup', paymentLimiter, auth(['provider']), validate(schemas.topupVerify), walletController.topUpWallet);
router.patch('/bank-details', auth(['provider']), validate(schemas.bankDetails), walletController.updateBankDetails);
router.get('/payouts', auth(['provider']), walletController.listMyPayouts);
router.post('/request-payout', paymentLimiter, auth(['provider']), validate(schemas.payoutRequest), walletController.requestPayout);

module.exports = router;
