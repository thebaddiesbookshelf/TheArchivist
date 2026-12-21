const {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags
} = require('discord.js');

const Badge = require('../models/Badge');
const Category = require('../models/Category');
const { isAdmin } = require('../utils/permissions');

function panel(title, description) {
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [
      new ContainerBuilder()
        .setAccentColor(0xFF1493)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## ${title}`)
        )
        .addSeparatorComponents(new SeparatorBuilder())
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(description)
        )
    ]
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('claimsettings')
    .setDescription('Manage badge claim eligibility (Team Only)')
    .addSubcommand(sub =>
      sub.setName('badge')
        .setDescription('Manage claims for an individual badge')
        .addStringOption(option =>
          option.setName('name')
            .setDescription('Badge name')
            .setRequired(true)
            .setAutocomplete(true))
        .addBooleanOption(option =>
          option.setName('claimable')
            .setDescription('Allow members to claim this badge')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('category')
        .setDescription('Manage claims for an entire category')
        .addStringOption(option =>
          option.setName('name')
            .setDescription('Category name')
            .setRequired(true)
            .setAutocomplete(true))
        .addBooleanOption(option =>
          option.setName('claimable')
            .setDescription('Allow claims within this category')
            .setRequired(true))),

  async autocomplete(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.respond([]);
    }

    const type = interaction.options.getSubcommand();
    const Model = type === 'badge' ? Badge : Category;

    const search = interaction.options.getFocused()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const results = await Model.find({
      name: { $regex: search, $options: 'i' }
    })
      .select('name')
      .sort({ name: 1 })
      .limit(25)
      .lean();

    return interaction.respond(
      results.map(item => ({
        name: item.name.slice(0, 100),
        value: item._id.toString()
      }))
    );
  },

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.reply({
        content: 'You do not have permission to use this command.',
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const type = interaction.options.getSubcommand();
    const id = interaction.options.getString('name');
    const claimable = interaction.options.getBoolean('claimable');
    const Model = type === 'badge' ? Badge : Category;

    if (!/^[a-f0-9]{24}$/i.test(id)) {
      return interaction.editReply(
        panel('CLAIM SETTINGS', 'Please select a valid autocomplete result.')
      );
    }

    const item = await Model.findByIdAndUpdate(
      id,
      { $set: { claimable } },
      { new: true }
    ).lean();

    if (!item) {
      return interaction.editReply(
        panel('CLAIM SETTINGS', 'The selected item could not be found.')
      );
    }

    let details = [
      `**${type === 'badge' ? 'Badge' : 'Category'}:** ${item.name}`,
      `**Claims:** ${claimable ? 'Enabled' : 'Disabled'}`
    ];

    if (type === 'category') {
      const count = await Badge.countDocuments({
        category: item._id
      });

      details.push(`**Badges in category:** ${count}`);
      details.push(
        claimable
          ? 'Individually disabled badges will remain unavailable.'
          : 'All badges in this category are unavailable for new claims.'
      );
    } else {
      const category = await Category.findById(item.category).lean();

      if (claimable && category?.claimable === false) {
        details.push(
          'This badge remains unavailable until its category is reopened.'
        );
      }
    }

    details.push('Existing badge ownership is unaffected.');

    return interaction.editReply(
      panel('CLAIM SETTINGS UPDATED', details.join('\n\n'))
    );
  }
};
