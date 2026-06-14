const mongoose = require('mongoose');

const ConditionSchema = new mongoose.Schema({
  field: { type: String, required: true }, // e.g. "totalSpend", "lastOrderDate", "city", "orderCount"
  operator: { type: String, required: true }, // "gt", "lt", "eq", "contains", "in"
  value: { type: mongoose.Schema.Types.Mixed, required: true }
});

const SegmentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  rules: {
    operator: {
      type: String,
      enum: ['AND', 'OR'],
      default: 'AND'
    },
    conditions: {
      type: [ConditionSchema],
      default: []
    }
  },
  audienceSize: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Calculate audience size before saving
SegmentSchema.pre('save', async function (next) {
  try {
    const Customer = mongoose.model('Customer');
    const segmentEngine = require('../services/segmentEngine');
    
    // Generate MongoDB query from rules
    const query = segmentEngine.buildQuery(this.rules);
    
    // Count matches in Customer collection
    const count = await Customer.countDocuments(query);
    this.audienceSize = count;
    next();
  } catch (err) {
    // If it fails (e.g., in seed script when Customer model is not yet compiled), default to 0 and continue
    this.audienceSize = 0;
    next();
  }
});

module.exports = mongoose.model('Segment', SegmentSchema);
