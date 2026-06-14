const mongoose = require('mongoose');

const CampaignSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  segmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Segment',
    required: true
  },
  channel: {
    type: String,
    enum: ['whatsapp', 'sms', 'email', 'rcs'],
    required: true
  },
  messageTemplate: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['draft', 'scheduled', 'running', 'completed'],
    default: 'draft'
  },
  scheduledAt: {
    type: Date,
    default: null
  },
  stats: {
    total: { type: Number, default: 0 },
    sent: { type: Number, default: 0 },
    delivered: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    opened: { type: Number, default: 0 },
    read: { type: Number, default: 0 },
    clicked: { type: Number, default: 0 },
    converted: { type: Number, default: 0 },
    revenue: { type: Number, default: 0 }
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true // Index on Campaign.createdAt
  }
});

module.exports = mongoose.model('Campaign', CampaignSchema);
