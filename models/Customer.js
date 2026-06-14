const mongoose = require('mongoose');

const CustomerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  },
  city: {
    type: String,
    required: true,
    trim: true
  },
  gender: {
    type: String,
    enum: ['Male', 'Female', 'Other'],
    required: true
  },
  tags: {
    type: [String],
    default: []
  },
  totalSpend: {
    type: Number,
    default: 0
  },
  orderCount: {
    type: Number,
    default: 0
  },
  lastOrderDate: {
    type: Date,
    default: null
  },
  firstOrderDate: {
    type: Date,
    default: null
  },
  preferredChannel: {
    type: String,
    enum: ['whatsapp', 'sms', 'email', 'rcs'],
    default: 'email'
  },
  purchasedCategories: {
    type: [String],
    default: []
  },
  engagementScore: {
    type: Number,
    default: 0
  },
  openRate: {
    type: Number,
    default: 0
  },
  clickRate: {
    type: Number,
    default: 0
  },
  healthScore: {
    type: Number,
    default: 0
  },
  conversionProbability: {
    type: Number,
    default: 0
  },
  churnRisk: {
    type: Number,
    default: 0
  },
  ltvEstimate: {
    type: Number,
    default: 0
  },
  smartChannelRecommendation: {
    type: String,
    enum: ['whatsapp', 'sms', 'email', 'rcs'],
    default: 'email'
  },
  intelligenceTag: {
    type: String,
    default: ''
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true // Index on Customer.createdAt
  }
});

module.exports = mongoose.model('Customer', CustomerSchema);
