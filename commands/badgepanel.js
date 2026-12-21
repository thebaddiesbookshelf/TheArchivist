const {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');

const { isAdmin } = require('../utils/permissions');

function section(title, description, label, action) {
  return new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder()
        .setContent(`**${title}**\n${description}`)
    )
    .setButtonAccessory(
      new ButtonBuilder()
        .setCustomId(`badgepanel:${action}`)
        .setLabel(label)
        .setStyle(ButtonStyle.Secondary)
    );
}

function buildBadgePanel() {
  const container = new ContainerBuilder()
    .setAccentColor(0xFF1493)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent([
        '# ౨ৎ THE BADGE ARCHIVES',
        '',
        'Welcome to the official badge archives of **The Baddies Bookshelf**. From reading milestones to unforgettable community moments, every achievement deserves a place in your collection.'
      ].join('\n'))
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      section(
        '♡ Your Library Card',
        'Explore your personal collection of earned badges.',
        'Library Card',
        'librarycard'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      section(
        '♡ The Badge Catalog',
        'Discover every badge in our archives.',
        'Catalog',
        'catalog'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      section(
        '♡ The Leaderboard',
        'Meet our most dedicated badge collectors.',
        'Leaderboard',
        'leaderboard'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(
      section(
        '♡ Claim a Badge',
        'Earned something new? Use `/claim` to submit your badge request with a screenshot or Discord message link. Please allow at least 24 hours for review.',
        'My Claims',
        'myclaims'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent([
        '-# Every badge tells a little piece of your story. ♡'
      ].join('\n'))
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    allowedMentions: { parse: [] }
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('badgepanel')
    .setDescription('Post the permanent badge archives panel (Team Only)'),

  async execute(interaction) {
    if (!interaction.guildId || !isAdmin(interaction.member)) {
      return interaction.reply({
        content: 'You do not have permission to post this panel.',
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    const message = await interaction.channel.send(
      buildBadgePanel()
    );

    return interaction.editReply({
      content: `♡ The Badge Archives panel has been posted!\n${message.url}`
    });
  }
};
