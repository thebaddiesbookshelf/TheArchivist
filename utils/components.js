const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require('discord.js');

const COLORS = {
  pink: 0xFF1493,
  approved: 0xFF3CAC,
  denied: 0xA84D7B,
  pending: 0xFF1493
};

function createPanel(title, description, color = COLORS.pink) {
  const container = new ContainerBuilder()
    .setAccentColor(color)
    .addTextDisplayComponents(
      new TextDisplayBuilder()
        .setContent(`## ${title}`)
    );

  if (description) {
    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(description)
      );
  }

  return container;
}

function addSection(container, content) {
  return container
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(content)
    );
}

function panelPayload(container, ephemeral = false) {
  return {
    flags: ephemeral
      ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
      : MessageFlags.IsComponentsV2,
    components: [container],
    allowedMentions: {
      parse: []
    }
  };
}

module.exports = {
  COLORS,
  createPanel,
  addSection,
  panelPayload
};
