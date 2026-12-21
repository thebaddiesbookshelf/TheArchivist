const {
  MessageFlags,
  AttachmentBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  escapeMarkdown
} = require('discord.js');

const path = require('node:path');

const {
  getBadgeImagePath,
  badgeImageExists
} = require('../utils/fileHandler');

const Badge = require('../models/Badge');
const BadgeClaim = require('../models/BadgeClaim');
const UserBadge = require('../models/UserBadge');
const config = require('../utils/config');

const { isAdmin } = require('../utils/permissions');
const { buildClaimReview } = require('../services/claimPanels');

const {
  createPanel,
  panelPayload
} = require('../utils/components');

function replyPanel(title, description) {
  return panelPayload(createPanel(title, description));
}

async function refreshReview(guild, claim) {
  const channel = await guild.channels.fetch(claim.reviewChannelId);
  const message = await channel.messages.fetch(claim.reviewMessageId);

  const attachmentName = message.attachments.first()?.name || null;

  await message.edit(buildClaimReview(claim, attachmentName));
}

async function notifyMember(interaction, claim) {
  const channelId =
    process.env.BADGE_NOTIFICATION_CHANNEL_ID ||
    config.badgeNotificationChannelId ||
    process.env.LIBRARY_CARD_CHANNEL_ID ||
    config.libraryCardChannelId;

  if (!channelId) {
    throw new Error('Badge notification channel is not configured.');
  }

  const channel = await interaction.guild.channels.fetch(channelId);

  if (!channel?.isSendable()) {
    throw new Error('Badge notification channel is unavailable.');
  }

  let container;
  let badgeAttachment = null;

  if (claim.status === 'approved') {
    const title = '౨ৎ A NEW ADDITION TO YOUR ARCHIVES';

    const description = [
      `<@${claim.userId}>, your claim for **${claim.badgeName}** has been approved by <@${claim.reviewedBy}>! Your new badge is now available in your library card.`,
      'Congratulations, baddie! ♡'
    ].join('\n\n');

    try {
      const badge = await Badge.findById(claim.badgeId)
        .select('imageUrl')
        .lean();

      if (badge?.imageUrl && badgeImageExists(badge.imageUrl)) {
        const imagePath = getBadgeImagePath(badge.imageUrl);
        const extension = path.extname(imagePath).toLowerCase();

        if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension)) {
          const filename = `awarded-badge${extension}`;

          badgeAttachment = new AttachmentBuilder(imagePath, {
            name: filename
          });

          container = createPanel(title);

          container.addSectionComponents(
            new SectionBuilder()
              .addTextDisplayComponents(
                new TextDisplayBuilder()
                  .setContent(description)
              )
              .setThumbnailAccessory(
                new ThumbnailBuilder()
                  .setURL(`attachment://${filename}`)
              )
          );
        }
      }
    } catch (error) {
      console.warn('[CLAIMS] Badge thumbnail unavailable:', error.message);
      badgeAttachment = null;
      container = null;
    }

    if (!container) {
      container = createPanel(title, description);
    }
  } else if (claim.status === 'denied') {
    container = createPanel(
      '౨ৎ AN UPDATE FROM THE ARCHIVES',
      [
        `<@${claim.userId}>, your claim for **${claim.badgeName}** could not be approved at this time. You may view the reason below and resubmit your claim with updated evidence if applicable.`,
        'Thank you for understanding, baddie! ♡'
      ].join('\n\n')
    );

    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`claim:view-reason:${claim._id}`)
          .setLabel('♡ View Reason')
          .setStyle(ButtonStyle.Secondary)
      )
    );
  } else {
    return;
  }

  const payload = panelPayload(container);

  payload.allowedMentions = {
    parse: [],
    users: [claim.userId],
    roles: [],
    repliedUser: false
  };

  if (badgeAttachment) {
    payload.files = [badgeAttachment];
  }

  await channel.send(payload);

  await BadgeClaim.updateOne(
    { _id: claim._id },
    { $set: { notificationSent: true } }
  );
}


async function handleViewReason(interaction) {
  await interaction.deferReply({
    flags: MessageFlags.Ephemeral
  });

  const claimId = interaction.customId.split(':')[2];

  if (
    !interaction.guildId ||
    !/^[a-f0-9]{24}$/i.test(claimId || '')
  ) {
    return interaction.editReply(
      replyPanel(
        'CLAIM UNAVAILABLE',
        'This claim is no longer available.'
      )
    );
  }

  const claim = await BadgeClaim.findOne({
    _id: claimId,
    guildId: interaction.guildId,
    userId: interaction.user.id,
    status: 'denied'
  })
    .select('badgeName categoryName denialReason')
    .lean();

  if (!claim) {
    return interaction.editReply(
      replyPanel(
        '♡ PRIVATE CLAIM DETAILS',
        'Only the member who submitted this claim can view its denial reason.'
      )
    );
  }

  return interaction.editReply(
    replyPanel(
      '౨ৎ CLAIM REVIEW DETAILS',
      [
        `**Badge:** ${claim.badgeName}`,
        `**Category:** ${claim.categoryName}`,
        '**Status:** Denied',
        '',
        `**Reason:** ${claim.denialReason || 'No reason was recorded.'}`,
        '',
        '-# This information is private to you.'
      ].join('\n')
    )
  );
}

async function handleClaimInteraction(interaction) {
  if (
    interaction.isButton() &&
    interaction.customId.startsWith('claim:view-reason:')
  ) {
    return handleViewReason(interaction);
  }

  if (!interaction.guildId || !isAdmin(interaction.member)) {
    return interaction.reply({
      content: 'You do not have permission to review badge claims.',
      flags: MessageFlags.Ephemeral
    });
  }

  const [, action, claimId] = interaction.customId.split(':');

  if (!/^[a-f0-9]{24}$/i.test(claimId)) {
    return interaction.reply({
      content: 'Invalid claim ID.',
      flags: MessageFlags.Ephemeral
    });
  }

  const claim = await BadgeClaim.findOne({
    _id: claimId,
    guildId: interaction.guildId,
    reviewChannelId: interaction.channelId
  }).lean();

  if (
    !claim ||
    claim.status !== 'pending' ||
    !claim.reviewMessageId ||
    interaction.message?.id !== claim.reviewMessageId
  ) {
    return interaction.reply({
      content: 'This claim is unavailable or has already been processed.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'deny' && interaction.isButton()) {
    const modal = new ModalBuilder()
      .setCustomId(`claim:deny-submit:${claimId}`)
      .setTitle('Deny Badge Claim');

    const reason = new TextInputBuilder()
      .setCustomId('reason')
      .setLabel('Reason for denial')
      .setPlaceholder('Explain why this claim could not be approved.')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(1000);

    modal.addComponents(
      new ActionRowBuilder().addComponents(reason)
    );

    return interaction.showModal(modal);
  }

  const approving = action === 'approve' && interaction.isButton();

  const denying =
    action === 'deny-submit' &&
    interaction.isModalSubmit();

  if (!approving && !denying) return;

  await interaction.deferReply({
    flags: MessageFlags.Ephemeral
  });

  let finalClaim;
  let newlyAwarded = false;

  const session = await BadgeClaim.startSession();

  try {
    await session.withTransaction(async () => {
      newlyAwarded = false;
      finalClaim = null;

      const current = await BadgeClaim.findOne({
        _id: claimId,
        guildId: interaction.guildId,
        status: 'pending',
        active: true
      }).session(session);

      if (!current) {
        throw new Error('This claim has already been processed.');
      }

      if (approving) {
        const badge = await Badge.findById(current.badgeId)
          .session(session);

        if (!badge) {
          throw new Error('This badge no longer exists.');
        }

        const result = await UserBadge.updateOne(
          {
            guildId: current.guildId,
            userId: current.userId,
            badgeId: current.badgeId
          },
          {
            $setOnInsert: {
              awardedBy: interaction.user.id,
              awardedAt: new Date()
            }
          },
          {
            upsert: true,
            session
          }
        );

        newlyAwarded = result.upsertedCount === 1;
        current.status = 'approved';
      } else {
        current.status = 'denied';
        current.denialReason = escapeMarkdown(
          interaction.fields.getTextInputValue('reason').trim()
        ).slice(0, 1000);

        if (!current.denialReason) {
          throw new Error('A denial reason is required.');
        }
      }

      current.active = false;
      current.reviewedBy = interaction.user.id;
      current.reviewedAt = new Date();

      await current.save({ session });

      finalClaim = current.toObject();
    });
  } catch (error) {
    console.error('Claim decision failed:', error);

    return interaction.editReply(
      replyPanel(
        'CLAIM NOT PROCESSED',
        'The decision could not be completed. Refresh the review and try again.'
      )
    );
  } finally {
    await session.endSession();
  }

  const warnings = [];

  try {
    await refreshReview(interaction.guild, finalClaim);
  } catch (error) {
    console.error('Claim panel update failed:', error);
    warnings.push('The team review panel could not be refreshed.');
  }


  try {
    await notifyMember(interaction, finalClaim);
  } catch (error) {
    console.error('Claim notification failed:', error);

    warnings.push(
      denying
        ? 'The denial notification could not be sent. The reason remains saved in the claim history.'
        : 'The public approval notification could not be sent.'
    );
  }

  const description = [
    `**Member:** <@${finalClaim.userId}>`,
    `**Badge:** ${finalClaim.badgeName}`,
    `**Decision:** ${finalClaim.status.toUpperCase()}`,
    approving
      ? newlyAwarded
        ? 'The badge has been added to their library card.'
        : 'The member already owned this badge. No duplicate was created.'
      : 'The denial reason has been recorded.'
  ];

  if (warnings.length) {
    description.push(`**Notification warnings:**\n${warnings.join('\n')}`);
  }

  return interaction.editReply(
    replyPanel(
      approving ? '౨ৎ CLAIM APPROVED' : '౨ৎ CLAIM DENIED',
      description.join('\n\n')
    )
  );
}

module.exports = { handleClaimInteraction };
