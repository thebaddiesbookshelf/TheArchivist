const { MessageFlags } = require('discord.js');

const commands = {
  librarycard: require('../commands/badges'),
  catalog: require('../commands/badges_all'),
  leaderboard: require('../commands/leaderboard'),
  myclaims: require('../commands/myclaims')
};

async function handleBadgePanelInteraction(interaction) {
  if (!interaction.guildId || !interaction.isButton()) {
    return;
  }

  const action = interaction.customId.split(':')[1];

  if (!Object.prototype.hasOwnProperty.call(commands, action)) {
    return interaction.reply({
      content: 'This option is unavailable.',
      flags: MessageFlags.Ephemeral
    });
  }

  const command = commands[action];

  const adaptedInteraction = new Proxy(interaction, {
    get(target, property) {
      if (property === 'options') {
        return {
          getString: () => null,
          getUser: () => null
        };
      }

      const value = Reflect.get(target, property, target);

      return typeof value === 'function'
        ? value.bind(target)
        : value;
    }
  });

  await command.execute(adaptedInteraction);
}

module.exports = { handleBadgePanelInteraction };
