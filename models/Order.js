const mongoose = require('mongoose');

const OrderItemSchema = new mongoose.Schema({
  name: { type: String, required: true },
  category: { type: String, required: true },
  price: { type: Number, required: true },
  qty: { type: Number, required: true }
});

const OrderSchema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Customer',
    required: true,
    index: true // Index on customerId
  },
  orderValue: {
    type: Number,
    required: true
  },
  items: {
    type: [OrderItemSchema],
    default: []
  },
  status: {
    type: String,
    required: true,
    enum: ['completed', 'pending', 'cancelled'],
    default: 'completed'
  },
  channel: {
    type: String,
    enum: ['online', 'in-store', 'app'],
    default: 'online'
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true // Index on Order.createdAt
  }
});

module.exports = mongoose.model('Order', OrderSchema);
