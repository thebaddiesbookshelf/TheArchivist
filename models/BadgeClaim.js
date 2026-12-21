const mongoose = require('mongoose');

const badgeClaimSchema = new mongoose.Schema({
  guildId: {
    type: String,
    required: true
  },
  userId: {
    type: String,
    required: true
  },
  badgeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Badge',
    required: true
  },
  badgeName: {
    type: String,
    required: true
  },
  categoryName: {
    type: String,
    required: true
  },
  proofUrl: {
    type: String,
    default: null
  },
  proofFilename: {
    type: String,
    default: null
  },
  messageLink: {
    type: String,
    default: null
  },
  notes: {
    type: String,
    default: '',
    maxlength: 1000
  },
  status: {
    type: String,
    enum: [
      'pending',
      'processing',
      'approved',
      'denied',
      'cancelled'
    ],
    default: 'pending'
  },
  active: {
    type: Boolean,
    default: true
  },
  reviewChannelId: {
    type: String,
    default: null
  },
  reviewMessageId: {
    type: String,
    default: null
  },
  reviewedBy: {
    type: String,
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  denialReason: {
    type: String,
    default: null,
    maxlength: 1000
  },
  notificationSent: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

badgeClaimSchema.index(
  { guildId: 1, userId: 1, badgeId: 1 },
  {
    unique: true,
    partialFilterExpression: { active: true }
  }
);

badgeClaimSchema.index({
  guildId: 1,
  userId: 1,
  createdAt: -1
});

badgeClaimSchema.index({
  guildId: 1,
  status: 1,
  createdAt: 1
});

module.exports = mongoose.model('BadgeClaim', badgeClaimSchema);
