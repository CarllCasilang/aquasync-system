const express = require('express');
const router = express.Router();
const deliveryController = require('../controllers/deliveryController');

// Siguraduhing tugma ang pangalan ng function sa controller
router.put('/update-status', deliveryController.updateDeliveryStatus);
router.get('/logs/:orderId', deliveryController.getOrderTrackingLogs);

module.exports = router;