const fs = require('node:fs');
const path = require('node:path');

const configPath = path.resolve(__dirname, '../config.json');

const local = fs.existsSync(configPath)
  ? require(configPath)
  : {};

function setting(envName, localName) {
  return process.env[envName] || local[localName];
}

module.exports = {
  ...local,

  token: setting('DISCORD_TOKEN', 'token'),
  clientId: setting('CLIENT_ID', 'clientId'),
  guildId: setting('GUILD_ID', 'guildId'),
  mongoUri: setting('MONGO_URI', 'mongoUri'),

  adminRoleId: setting('ADMIN_ROLE_ID', 'adminRoleId'),
  teamRoleId: setting('TEAM_ROLE_ID', 'teamRoleId'),

  libraryCardChannelId: setting(
    'LIBRARY_CARD_CHANNEL_ID',
    'libraryCardChannelId'
  ),

  badgeLogThreadId: setting(
    'BADGE_LOG_THREAD_ID',
    'badgeLogThreadId'
  ),

  claimReviewPingUserId:
    setting('CLAIM_REVIEW_PING_USER_ID', 'claimReviewPingUserId') ||
    '995441043505946634',

  claimReviewChannelId: setting(
    'CLAIM_REVIEW_CHANNEL_ID',
    'claimReviewChannelId'
  ),

  badgeNotificationChannelId:
    setting(
      'BADGE_NOTIFICATION_CHANNEL_ID',
      'badgeNotificationChannelId'
    ) ||
    setting(
      'LIBRARY_CARD_CHANNEL_ID',
      'libraryCardChannelId'
    )
};
