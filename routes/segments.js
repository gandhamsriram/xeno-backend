const express = require('express');
const router = express.Router();
const Segment = require('../models/Segment');
const Customer = require('../models/Customer');
const segmentEngine = require('../services/segmentEngine');
const authMiddleware = require('./authMiddleware');

// @route   GET /api/segments
// @desc    List all segments
router.get('/', authMiddleware, async (req, res) => {
  try {
    const segments = await Segment.find().sort({ createdAt: -1 });
    res.json(segments);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching segments: ' + err.message });
  }
});

// @route   POST /api/segments
// @desc    Create a new segment
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name, description, rules } = req.body;
    if (!name || !rules) {
      return res.status(400).json({ error: 'Missing name or rules for segment' });
    }

    const segment = new Segment({
      name,
      description,
      rules
    });

    // Save will trigger the pre-save hook to calculate audienceSize
    await segment.save();
    res.status(201).json(segment);
  } catch (err) {
    res.status(500).json({ error: 'Error creating segment: ' + err.message });
  }
});

// @route   POST /api/segments/preview
// @desc    Preview a segment's audience count and sample from raw rules in body (before saving)
router.post('/preview', authMiddleware, async (req, res) => {
  try {
    const { rules } = req.body;
    if (!rules) {
      return res.status(400).json({ error: 'Rules required for preview' });
    }

    const query = segmentEngine.buildQuery(rules);
    const count = await Customer.countDocuments(query);
    const sample = await Customer.find(query).limit(10).select('name email city totalSpend orderCount');

    res.json({
      audienceSize: count,
      sample
    });
  } catch (err) {
    res.status(500).json({ error: 'Error compiling rules preview: ' + err.message });
  }
});

// @route   GET /api/segments/suggestions
// @desc    Retrieve 1-click AI Audience Segment suggestions with active database counts
router.get('/suggestions', authMiddleware, async (req, res) => {
  try {
    const suggestions = [
      {
        id: 'sug_convert',
        name: 'Customers Likely to Convert',
        description: 'Shoppers with high engagement scores (>75) who have not ordered in the last 30 days.',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'engagementScore', operator: 'gt', value: 75 },
            { field: 'lastOrderDate', operator: 'lt', value: '30days' }
          ]
        }
      },
      {
        id: 'sug_dormant_vip',
        name: 'Dormant High Spenders',
        description: 'Premium shoppers with spend over ₹7,000 who have not purchased in the last 60 days.',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'totalSpend', operator: 'gt', value: 7000 },
            { field: 'lastOrderDate', operator: 'lt', value: '60days' }
          ]
        }
      },
      {
        id: 'sug_new_customers',
        name: 'New Registrants',
        description: 'First-time shoppers who registered in the last 30 days.',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'orderCount', operator: 'eq', value: 1 },
            { field: 'createdAt', operator: 'gt', value: '30days' }
          ]
        }
      },
      {
        id: 'sug_frequent_buyers',
        name: 'Frequent Buyers',
        description: 'Shoppers who have placed 4 or more successful orders.',
        rules: {
          operator: 'AND',
          conditions: [
            { field: 'orderCount', operator: 'gt', value: 3 }
          ]
        }
      }
    ];

    const computedSuggestions = await Promise.all(suggestions.map(async (sug) => {
      const query = segmentEngine.buildQuery(sug.rules);
      const count = await Customer.countDocuments(query);
      return {
        ...sug,
        audienceSize: count
      };
    }));

    res.json(computedSuggestions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch suggestions: ' + err.message });
  }
});

// @route   GET /api/segments/:id/preview
// @desc    Preview a segment's audience count and sample by ID
router.get('/:id/preview', authMiddleware, async (req, res) => {
  try {
    const segment = await Segment.findById(req.params.id);
    if (!segment) {
      return res.status(404).json({ error: 'Segment not found' });
    }

    const query = segmentEngine.buildQuery(segment.rules);
    const count = await Customer.countDocuments(query);
    const sample = await Customer.find(query).limit(10).select('name email city totalSpend orderCount');

    // Sync audience size in segment just in case
    segment.audienceSize = count;
    await segment.save();

    res.json({
      audienceSize: count,
      sample
    });
  } catch (err) {
    res.status(500).json({ error: 'Error previewing segment: ' + err.message });
  }
});

// @route   PUT /api/segments/:id
// @desc    Update a segment
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const { name, description, rules } = req.body;
    const segment = await Segment.findById(req.params.id);

    if (!segment) {
      return res.status(404).json({ error: 'Segment not found' });
    }

    if (name) segment.name = name;
    if (description !== undefined) segment.description = description;
    if (rules) segment.rules = rules;

    // Save will trigger the pre-save hook to recalculate audienceSize
    await segment.save();
    res.json(segment);
  } catch (err) {
    res.status(500).json({ error: 'Error updating segment: ' + err.message });
  }
});

// @route   DELETE /api/segments/:id
// @desc    Delete a segment
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const segment = await Segment.findByIdAndDelete(req.params.id);
    if (!segment) {
      return res.status(404).json({ error: 'Segment not found' });
    }
    res.json({ message: 'Segment deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Error deleting segment: ' + err.message });
  }
});

module.exports = router;
