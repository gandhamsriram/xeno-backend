const express = require('express');
const router = express.Router();
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const authMiddleware = require('./authMiddleware');

// @route   POST /api/customers/bulk
// @desc    Bulk ingest customers
router.post('/bulk', authMiddleware, async (req, res) => {
  try {
    const customersArray = req.body;
    if (!Array.isArray(customersArray)) {
      return res.status(400).json({ error: 'Body must be an array of customers' });
    }

    const inserted = await Customer.insertMany(customersArray);
    res.status(201).json({ message: `Successfully ingested ${inserted.length} customers`, count: inserted.length });
  } catch (err) {
    res.status(500).json({ error: 'Bulk ingestion failed: ' + err.message });
  }
});

// @route   POST /api/customers
// @desc    Create a single customer
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name, email, phone, city, gender, tags, preferredChannel } = req.body;
    
    if (!name || !email || !phone || !city || !gender) {
      return res.status(400).json({ error: 'Missing required customer profile fields' });
    }

    const customer = new Customer({
      name,
      email,
      phone,
      city,
      gender,
      tags: tags || [],
      preferredChannel: preferredChannel || 'email'
    });

    await customer.save();
    res.status(201).json(customer);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ error: 'Customer with this email already exists' });
    }
    res.status(500).json({ error: 'Error creating customer: ' + err.message });
  }
});

// @route   GET /api/customers
// @desc    List customers with pagination, search, and filters
router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 20;
    const skip = (page - 1) * limit;

    const query = {};

    // 1. Search filter (name / email / phone)
    if (req.query.search) {
      query.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { email: { $regex: req.query.search, $options: 'i' } },
        { phone: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    // 2. City filter
    if (req.query.city) {
      query.city = req.query.city;
    }

    // 3. Gender filter
    if (req.query.gender) {
      query.gender = req.query.gender;
    }

    // 4. Preferred Channel filter
    if (req.query.preferredChannel) {
      query.preferredChannel = req.query.preferredChannel;
    }

    // 5. Tags filter (match if customer tags contains requested tag)
    if (req.query.tag) {
      query.tags = req.query.tag;
    }

    // 6. Spend filter
    if (req.query.minSpend || req.query.maxSpend) {
      query.totalSpend = {};
      if (req.query.minSpend) {
        query.totalSpend.$gte = Number(req.query.minSpend);
      }
      if (req.query.maxSpend) {
        query.totalSpend.$lte = Number(req.query.maxSpend);
      }
    }

    const total = await Customer.countDocuments(query);
    const customers = await Customer.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      customers,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching customers: ' + err.message });
  }
});

// @route   GET /api/customers/intelligence
// @desc    Get customer intelligence metrics and campaign recommendation cards
router.get('/intelligence', authMiddleware, async (req, res) => {
  try {
    const Customer = require('../models/Customer');
    const vipCount = await Customer.countDocuments({ intelligenceTag: 'VIP' });
    const highValueCount = await Customer.countDocuments({ intelligenceTag: 'High Value' });
    const atRiskCount = await Customer.countDocuments({ intelligenceTag: 'At Risk' });
    const dormantCount = await Customer.countDocuments({ intelligenceTag: 'Dormant' });
    const churnCount = await Customer.countDocuments({ intelligenceTag: 'Potential Churn' });
    const totalCount = await Customer.countDocuments();

    const recommendations = [
      {
        id: 'rec_1',
        title: 'VIP Winback Alert',
        message: `${highValueCount} high-value VIP customers have not purchased in the last 60 days.`,
        suggestedAction: 'Launch a direct WhatsApp premium winback campaign with an early access catalog code.',
        promptText: `Increase repeat purchases from dormant high-value customers`
      },
      {
        id: 'rec_2',
        title: 'Potential Churn Mitigation',
        message: `${churnCount} regular shoppers are showing signs of potential churn based on engagement indicators.`,
        suggestedAction: 'Send a witty RCS promotional campaign offering a ₹500 discount.',
        promptText: `Bring back customers at risk of churning`
      },
      {
        id: 'rec_3',
        title: 'Dormant Activation Opportunity',
        message: `${dormantCount} dormant customers have not ordered anything in over 90 days.`,
        suggestedAction: 'Dispatch an Email re-engagement push with a special "We Miss You" offer.',
        promptText: `Bring back customers who have not purchased in 90 days`
      }
    ];

    res.json({
      vipCount,
      highValueCount,
      atRiskCount,
      dormantCount,
      churnCount,
      totalCustomers: totalCount,
      recommendations
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to compile customer intelligence: ' + err.message });
  }
});

// @route   GET /api/customers/:id
// @desc    Get customer profile + order history timeline
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Get order history sorted newest first
    const orders = await Order.find({ customerId: customer._id }).sort({ createdAt: -1 });

    res.json({
      customer,
      orders
    });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching profile: ' + err.message });
  }
});

module.exports = router;
