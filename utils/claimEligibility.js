const Badge = require('../models/Badge');
const Category = require('../models/Category');

async function getClaimableBadgeFilter() {
  const categories = await Category.find({
    claimable: { $ne: false }
  }).select('_id').lean();

  return {
    claimable: { $ne: false },
    category: {
      $in: categories.map(category => category._id)
    }
  };
}

async function isBadgeClaimable(badgeId) {
  const filter = await getClaimableBadgeFilter();

  const badge = await Badge.exists({
    ...filter,
    _id: badgeId
  });

  return Boolean(badge);
}

module.exports = {
  getClaimableBadgeFilter,
  isBadgeClaimable
};
