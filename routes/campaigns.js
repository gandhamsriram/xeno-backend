const express = require('express');
const router = express.Router();
const Campaign = require('../models/Campaign');
const CommunicationLog = require('../models/CommunicationLog');
const campaignSender = require('../services/campaignSender');
const authMiddleware = require('./authMiddleware');

// @route   GET /api/campaigns
// @desc    List all campaigns
router.get('/', authMiddleware, async (req, res) => {
  try {
    const campaigns = await Campaign.find()
      .populate('segmentId', 'name audienceSize')
      .sort({ createdAt: -1 });
    res.json(campaigns);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching campaigns: ' + err.message });
  }
});

// @route   POST /api/campaigns
// @desc    Create a new campaign
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { name, segmentId, channel, messageTemplate, scheduledAt } = req.body;

    if (!name || !segmentId || !channel || !messageTemplate) {
      return res.status(400).json({ error: 'Missing required campaign fields' });
    }

    const campaign = new Campaign({
      name,
      segmentId,
      channel,
      messageTemplate,
      scheduledAt: scheduledAt || null,
      status: 'draft'
    });

    await campaign.save();
    res.status(201).json(campaign);
  } catch (err) {
    res.status(500).json({ error: 'Error creating campaign: ' + err.message });
  }
});

// @route   POST /api/campaigns/:id/launch
// @desc    Launch campaign (trigger campaign sender in background)
router.post('/:id/launch', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await Campaign.findById(id);

    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }

    if (campaign.status === 'running' || campaign.status === 'completed') {
      return res.status(400).json({ error: 'Campaign has already been launched' });
    }

    // Launch asynchronously
    await campaignSender.launchCampaign(campaign._id);

    res.json({ message: 'Campaign launch initiated successfully', campaignId: campaign._id });
  } catch (err) {
    res.status(500).json({ error: 'Campaign launch failed: ' + err.message });
  }
});

// @route   GET /api/campaigns/:id/stats
// @desc    Get real-time stats for a campaign
router.get('/:id/stats', authMiddleware, async (req, res) => {
  try {
    const campaign = await Campaign.findById(req.params.id).populate('segmentId', 'name');
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching stats: ' + err.message });
  }
});

// @route   GET /api/campaigns/:id/logs
// @desc    Get communication logs for a campaign (with pagination)
router.get('/:id/logs', authMiddleware, async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 50;
    const skip = (page - 1) * limit;

    const campaignId = req.params.id;

    const total = await CommunicationLog.countDocuments({ campaignId });
    const logs = await CommunicationLog.find({ campaignId })
      .populate('customerId', 'name email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      logs,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching logs: ' + err.message });
  }
});

// Define Lifecycle Stages for validation
const STAGE_ORDER = {
  queued: 0,
  sent: 1,
  delivered: 2,
  failed: 2, // Terminal, placed at delivered equivalent
  opened: 3,
  read: 4,
  clicked: 5,
  converted: 6
};

function canProgress(currentStatus, newStatus) {
  if (currentStatus === 'failed' || currentStatus === 'converted') {
    return false; // Terminal states cannot progress
  }
  if (newStatus === 'failed') {
    return true; // Any non-terminal state can transition to failed
  }
  const currentIdx = STAGE_ORDER[currentStatus] !== undefined ? STAGE_ORDER[currentStatus] : -1;
  const newIdx = STAGE_ORDER[newStatus] !== undefined ? STAGE_ORDER[newStatus] : -1;
  return newIdx > currentIdx;
}

// @route   POST /api/campaigns/receipt
// @desc    Callback API from channel-service to record delivery events
//          NO AUTH MIDDLEWARE: called by public/stub service
router.post('/receipt', async (req, res) => {
  try {
    const { logId, status, timestamp } = req.body;

    if (!logId || !status) {
      return res.status(400).json({ error: 'logId and status are required' });
    }

    const log = await CommunicationLog.findById(logId);
    if (!log) {
      return res.status(404).json({ error: 'Communication log not found' });
    }

    // 1. Idempotency Check: check if status has already been recorded in statusHistory
    const isDuplicate = log.statusHistory.some(history => history.status === status);
    if (isDuplicate) {
      return res.status(200).json({ message: 'Event already processed (idempotent ignore)', logId });
    }

    // 2. Lifecycle Check: only allow forward progression in status
    if (!canProgress(log.status, status)) {
      return res.status(200).json({
        message: `Regression status ignored. Cannot transition from '${log.status}' to '${status}'.`,
        logId
      });
    }

    // 3. Handle Failure with Retry Mechanism
    if (status === 'failed') {
      await campaignSender.handleRetry(log);
      return res.json({ message: 'Callback delivery failure received. Triggered retry loop.', logId });
    }

    // 4. Update Log
    log.status = status;
    log.statusHistory.push({
      status,
      timestamp: timestamp ? new Date(timestamp) : new Date()
    });
    await log.save();

    // 5. Increment Campaign.stats[status] counter
    const campaignUpdate = {
      $inc: { [`stats.${status}`]: 1 }
    };

    if (status === 'converted') {
      const Order = require('../models/Order');
      const lastOrder = await Order.findOne({ customerId: log.customerId }).sort({ createdAt: -1 });
      const purchaseValue = lastOrder ? lastOrder.orderValue : Math.floor(Math.random() * 3200) + 800;
      campaignUpdate.$inc['stats.revenue'] = purchaseValue;
    }

    await Campaign.findByIdAndUpdate(log.campaignId, campaignUpdate);

    res.json({ message: 'Receipt recorded successfully', logId, status });
  } catch (err) {
    res.status(500).json({ error: 'Receipt callback processing failed: ' + err.message });
  }
});

module.exports = router;
