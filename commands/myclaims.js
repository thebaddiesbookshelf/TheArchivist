const {
  SlashCommandBuilder,
  MessageFlags,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');

const BadgeClaim = require('../models/BadgeClaim');

const {
  createPanel,
  addSection,
  panelPayload
} = require('../utils/components');

const PAGE_SIZE = 3;

const STATUS_LABELS = {
  pending: 'Pending Review',
  processing: 'Processing',
  approved: 'Approved',
  denied: 'Denied'
};

const FILTERS = [
  { label: '♡ All Claims', value: 'all' },
  { label: '♡ Pending Review', value: 'pending' },
  { label: '♡ Approved Claims', value: 'approved' },
  { label: '♡ Denied Claims', value: 'denied' }
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('myclaims')
    .setDescription('Privately view your badge claim history'),

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    if (!interaction.guildId) {
      return interaction.editReply(
        panelPayload(
          createPanel(
            'MY BADGE CLAIMS',
            'Please use this command in the server.'
          )
        )
      );
    }

    let status = 'all';
    let currentPage = 0;
    let totalPages = 1;
    let busy = false;
    let closed = false;
    let lastContainer;

    const prefix = `myclaims:${interaction.id}`;

    async function renderPage() {
      const filter = {
        guildId: interaction.guildId,
        userId: interaction.user.id,
        status: { $ne: 'cancelled' }
      };

      if (status === 'pending') {
        filter.status = {
          $in: ['pending', 'processing']
        };
      } else if (status !== 'all') {
        filter.status = status;
      }

      const total = await BadgeClaim.countDocuments(filter);

      totalPages = Math.max(
        1,
        Math.ceil(total / PAGE_SIZE)
      );

      currentPage = Math.max(
        0,
        Math.min(currentPage, totalPages - 1)
      );

      const claims = await BadgeClaim.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(currentPage * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean();

      const container = createPanel(
        '౨ৎ MY BADGE CLAIMS'
      );

      if (!closed) {
        const dropdown = new StringSelectMenuBuilder()
          .setCustomId(`${prefix}:filter`)
          .setPlaceholder('Filter your badge claims')
          .addOptions(
            FILTERS.map(option => ({
              ...option,
              default: option.value === status
            }))
          );

        container.addActionRowComponents(
          new ActionRowBuilder().addComponents(dropdown)
        );
      }

      if (!claims.length) {
        addSection(
          container,
          status === 'all'
            ? 'You have not submitted any badge claims yet. Use `/claim` to get started! ♡'
            : 'You have no claims matching this status. ♡'
        );
      }

      for (const claim of claims) {
        const submitted = Math.floor(
          new Date(claim.createdAt).getTime() / 1000
        );

        const details = [
          `**♡ ${claim.badgeName}**`,
          `**Category:** ${claim.categoryName}`,
          `**Status:** ${STATUS_LABELS[claim.status] || claim.status}`,
          `**Submitted:** <t:${submitted}:R>`
        ];

        if (claim.reviewedAt) {
          const reviewed = Math.floor(
            new Date(claim.reviewedAt).getTime() / 1000
          );

          details.push(`**Reviewed:** <t:${reviewed}:R>`);
        }

        if (claim.status === 'denied' && claim.denialReason) {
          details.push(
            `**Reason:** ${claim.denialReason.slice(0, 1000)}`
          );
        }

        addSection(container, details.join('\n'));
      }

      addSection(
        container,
        [
          `-# Page ${currentPage + 1} of ${totalPages} | ${total} matching claims`,
          '-# Every badge tells a little piece of your story. ♡'
        ].join('\n')
      );

      if (!closed) {
        const navigation = new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(`${prefix}:first`)
              .setLabel('≪')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(currentPage === 0),

            new ButtonBuilder()
              .setCustomId(`${prefix}:previous`)
              .setLabel('↢')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(currentPage === 0),

            new ButtonBuilder()
              .setCustomId(`${prefix}:done`)
              .setLabel('♡ Done ♡')
              .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
              .setCustomId(`${prefix}:next`)
              .setLabel('↣')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(currentPage >= totalPages - 1),

            new ButtonBuilder()
              .setCustomId(`${prefix}:last`)
              .setLabel('≫')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(currentPage >= totalPages - 1)
          );

        container.addActionRowComponents(navigation);
      }

      lastContainer = container;
      return panelPayload(container);
    }

    const message = await interaction.editReply(
      await renderPage()
    );

    const collector = message.createMessageComponentCollector({
      filter: component =>
        component.customId.startsWith(`${prefix}:`) &&
        component.user.id === interaction.user.id,
      time: 5 * 60 * 1000,
      idle: 60 * 1000
    });

    collector.on('collect', async component => {
      if (busy || closed) {
        return component.reply({
          content: 'Please wait for the current page to finish loading.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }

      busy = true;

      try {
        await component.deferUpdate();

        const action = component.customId.split(':').pop();

        if (action === 'done') {
          closed = true;

          await interaction.editReply(
            await renderPage()
          );

          collector.stop('done');
          return;
        }

        if (action === 'filter' && component.isStringSelectMenu()) {
          const selected = component.values[0];

          if (FILTERS.some(option => option.value === selected)) {
            status = selected;
            currentPage = 0;
          }
        }

        if (action === 'first') currentPage = 0;
        if (action === 'previous') currentPage--;
        if (action === 'next') currentPage++;
        if (action === 'last') currentPage = totalPages - 1;

        await interaction.editReply(
          await renderPage()
        );
      } catch (error) {
        console.error('Claim history navigation failed:', error);

        await component.followUp({
          content: 'Unable to load your claims. Please try again.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      } finally {
        busy = false;

        if (closed && lastContainer) {
          await removeControls();
        }
      }
    });

    async function removeControls() {
      if (!lastContainer) return;

      const payload = panelPayload(lastContainer);
      const data = lastContainer.toJSON();

      data.components = data.components.filter(
        component => component.type !== 1
      );

      payload.components = [data];

      await interaction.editReply(payload).catch(() => {});
    }

    collector.on('end', async () => {
      closed = true;

      if (!busy) {
        await removeControls();
      }
    });
  }
};