const config = require('./config');

function isAdmin(member) {
  if (!member) return false;

  return Boolean(
    member.permissions?.has('Administrator') ||

    (
      config.adminRoleId &&
      member.roles?.cache?.has(config.adminRoleId)
    ) ||

    (
      config.teamRoleId &&
      member.roles?.cache?.has(config.teamRoleId)
    )
  );
}

module.exports = { isAdmin };
