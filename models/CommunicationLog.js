const mongoose = require('mongoose');

const StatusHistorySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['queued', 'sent', 'delivered', 'failed', 'opened', 'read', 'clicked', 'converted'],
    required: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const CommunicationLogSchema = new mongoose.Schema({
  campaignId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Campaign',
    required: true,
    index: true // Index on campaignId
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
    index: true // Index on customerId
  },
  channel: {
    type: String,
    enum: ['whatsapp', 'sms', 'email', 'rcs'],
    required: true
  },
  recipient: {
    type: String,
    required: true
  },
  messageText: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['queued', 'sent', 'delivered', 'failed', 'opened', 'read', 'clicked', 'converted'],
    default: 'queued',
    index: true // Index on status
  },
  attempts: {
    type: Number,
    default: 1
  },
  statusHistory: {
    type: [StatusHistorySchema],
    default: []
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true // Index on createdAt
  }
});

// Automatically add initial status history before validation/saving
CommunicationLogSchema.pre('save', function (next) {
  if (this.isNew && this.statusHistory.length === 0) {
    this.statusHistory.push({
      status: this.status,
      timestamp: this.createdAt || new Date()
    });
  }
  next();
});

module.exports = mongoose.model('CommunicationLog', CommunicationLogSchema);
