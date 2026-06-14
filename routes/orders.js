const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Customer = require('../models/Customer');
const authMiddleware = require('./authMiddleware');

/**
 * Utility helper to update customer aggregates when orders are modified.
 */
async function updateCustomerStats(customerId) {
  try {
    const orders = await Order.find({ customerId }).sort({ createdAt: 1 });
    if (orders.length === 0) {
      await Customer.findByIdAndUpdate(customerId, {
        totalSpend: 0,
        orderCount: 0,
        firstOrderDate: null,
        lastOrderDate: null
      });
      return;
    }

    const totalSpend = orders.reduce((sum, o) => sum + o.orderValue, 0);
    const orderCount = orders.length;
    const firstOrderDate = orders[0].createdAt;
    const lastOrderDate = orders[orders.length - 1].createdAt;

    const categoriesSet = new Set();
    orders.forEach(o => {
      if (o.items && Array.isArray(o.items)) {
        o.items.forEach(it => {
          if (it.category) categoriesSet.add(it.category);
        });
      }
    });
    const purchasedCategories = Array.from(categoriesSet);

    await Customer.findByIdAndUpdate(customerId, {
      totalSpend,
      orderCount,
      firstOrderDate,
      lastOrderDate,
      purchasedCategories
    });
  } catch (err) {
    console.error(`Error updating stats for customer ${customerId}:`, err.message);
  }
}

// @route   POST /api/orders/bulk
// @desc    Bulk ingest orders
router.post('/bulk', authMiddleware, async (req, res) => {
  try {
    const ordersArray = req.body;
    if (!Array.isArray(ordersArray)) {
      return res.status(400).json({ error: 'Body must be an array of orders' });
    }

    const inserted = await Order.insertMany(ordersArray);

    // Get unique customerIds and update stats
    const customerIds = [...new Set(ordersArray.map(o => o.customerId))];
    await Promise.all(customerIds.map(id => updateCustomerStats(id)));

    res.status(201).json({
      message: `Successfully ingested ${inserted.length} orders`,
      count: inserted.length
    });
  } catch (err) {
    res.status(500).json({ error: 'Bulk order ingestion failed: ' + err.message });
  }
});

// @route   POST /api/orders
// @desc    Create a single order
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { customerId, orderValue, items, status, channel, createdAt } = req.body;

    if (!customerId || !orderValue) {
      return res.status(400).json({ error: 'Missing customerId or orderValue' });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const newOrder = new Order({
      customerId,
      orderValue,
      items: items || [],
      status: status || 'completed',
      channel: channel || 'online',
      createdAt: createdAt || new Date()
    });

    await newOrder.save();
    
    // Sync customer stats
    await updateCustomerStats(customerId);

    res.status(201).json(newOrder);
  } catch (err) {
    res.status(500).json({ error: 'Error creating order: ' + err.message });
  }
});

// @route   GET /api/orders
// @desc    List orders with filters
router.get('/', authMiddleware, async (req, res) => {
  try {
    const query = {};

    if (req.query.customerId) {
      query.customerId = req.query.customerId;
    }

    if (req.query.channel) {
      query.channel = req.query.channel;
    }

    if (req.query.status) {
      query.status = req.query.status;
    }

    if (req.query.minAmount || req.query.maxAmount) {
      query.orderValue = {};
      if (req.query.minAmount) {
        query.orderValue.$gte = Number(req.query.minAmount);
      }
      if (req.query.maxAmount) {
        query.orderValue.$lte = Number(req.query.maxAmount);
      }
    }

    const orders = await Order.find(query)
      .sort({ createdAt: -1 })
      .populate('customerId', 'name email');

    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching orders: ' + err.message });
  }
});

module.exports = router;
module.exports.updateCustomerStats = updateCustomerStats; // Expose for testing if needed
