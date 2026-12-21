const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder
} = require('discord.js');

const {
  createPanel,
  addSection,
  panelPayload,
  COLORS
} = require('../utils/components');

function buildClaimReview(claim, attachmentName = null) {
  const pending = claim.status === 'pending';

  const titles = {
    pending: '౨ৎ INCOMING BADGE CLAIM',
    processing: '౨ৎ PROCESSING BADGE CLAIM',
    approved: '౨ৎ BADGE CLAIM APPROVED',
    denied: '౨ৎ BADGE CLAIM DENIED',
    cancelled: '౨ৎ BADGE CLAIM CANCELLED'
  };

  const color = claim.status === 'denied'
    ? COLORS.denied
    : claim.status === 'approved'
      ? COLORS.approved
      : COLORS.pending;

  const container = createPanel(
    titles[claim.status],
    [
      `**Submitted By:** <@${claim.userId}>`,
      `**Badge:** ${claim.badgeName}`,
      `**Category:** ${claim.categoryName}`,
      `**Status:** ${claim.status.toUpperCase()}`
    ].join('\n'),
    color
  );

  if (claim.messageLink) {
    addSection(
      container,
      `**♡ Message Evidence**\n[View Discord Message](${claim.messageLink})`
    );
  }

  if (attachmentName) {
    addSection(container, '**♡ Screenshot Evidence**');

    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${attachmentName}`)
      )
    );
  }

  if (claim.notes) {
    addSection(
      container,
      `**♡ Additional Notes**\n${claim.notes}`
    );
  }

  if (claim.reviewedBy) {
    addSection(
      container,
      `**Reviewed By:** <@${claim.reviewedBy}>`
    );
  }

  if (claim.denialReason) {
    addSection(
      container,
      `**♡ Denial Reason**\n${claim.denialReason}`
    );
  }

  if (pending) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`claim:approve:${claim._id}`)
          .setLabel('Approve')
          .setStyle(ButtonStyle.Success),

        new ButtonBuilder()
          .setCustomId(`claim:deny:${claim._id}`)
          .setLabel('Deny')
          .setStyle(ButtonStyle.Danger)
      )
    );
  }

  const timestamp = Math.floor(
    new Date(claim.createdAt).getTime() / 1000
  );

  addSection(
    container,
    `-# Claim ID: ${claim._id}\n-# Submitted <t:${timestamp}:R>`
  );

  return panelPayload(container);
}

module.exports = { buildClaimReview };
