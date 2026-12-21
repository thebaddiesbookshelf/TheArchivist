const BadgeClaim = require('../models/BadgeClaim');

async function recoverInterruptedClaims(guildId) {
  const result = await BadgeClaim.updateMany(
    {
      guildId,
      status: 'pending',
      active: true,
      reviewMessageId: null
    },
    {
      $set: {
        status: 'cancelled',
        active: false
      }
    }
  );

  if (result.modifiedCount > 0) {
    console.warn(
      `[RECOVERY] Released ${result.modifiedCount} interrupted badge claims.`
    );
  } else {
    console.log('[RECOVERY] No interrupted badge claims found.');
  }
}

module.exports = { recoverInterruptedClaims };
