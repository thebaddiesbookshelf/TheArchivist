const {
  SlashCommandBuilder,
  MessageFlags,
  AttachmentBuilder,
  ChannelType,
  escapeMarkdown
} = require('discord.js');

const Badge = require('../models/Badge');
const UserBadge = require('../models/UserBadge');
const BadgeClaim = require('../models/BadgeClaim');
const config = require('../utils/config');

const {
  getClaimableBadgeFilter
} = require('../utils/claimEligibility');

const {
  createPanel,
  panelPayload
} = require('../utils/components');

const {
  buildClaimReview
} = require('../services/claimPanels');

const MAX_PROOF_SIZE = 8 * 1024 * 1024;

const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

function response(title, description) {
  return panelPayload(
    createPanel(title, description)
  );
}

function validMessageLink(link, guildId) {
  try {
    const url = new URL(link);

    if (url.protocol !== 'https:') return false;

    if (![
      'discord.com',
      'canary.discord.com',
      'ptb.discord.com'
    ].includes(url.hostname)) return false;

    const match = url.pathname.match(
      /^\/channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})\/?$/
    );

    return Boolean(match && match[1] === guildId);
  } catch {
    return false;
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('claim')
    .setDescription('Submit a badge claim for team approval')
    .addStringOption(option =>
      option.setName('badge')
        .setDescription('The badge you would like to claim')
        .setRequired(true)
        .setAutocomplete(true))
    .addStringOption(option =>
      option.setName('message-link')
        .setDescription('Evidence option 1: Discord message link (or upload a screenshot)')
        .setRequired(false)
        .setMaxLength(300))
    .addAttachmentOption(option =>
      option.setName('proof')
        .setDescription('Evidence option 2: Screenshot or photo (or provide a message link)')
        .setRequired(false))
    .addStringOption(option =>
      option.setName('notes')
        .setDescription('Anything else the team should know')
        .setMaxLength(1000)),

  async autocomplete(interaction) {
    if (!interaction.guildId) {
      return interaction.respond([]);
    }

    const identity = {
      guildId: interaction.guildId,
      userId: interaction.user.id
    };

    const [filter, owned, pending] = await Promise.all([
      getClaimableBadgeFilter(),

      UserBadge.distinct('badgeId', identity),

      BadgeClaim.distinct('badgeId', {
        ...identity,
        active: true
      })
    ]);

    const search = interaction.options.getFocused()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const badges = await Badge.find({
      ...filter,
      _id: { $nin: [...owned, ...pending] },
      name: { $regex: search, $options: 'i' }
    })
      .select('name category')
      .populate('category', 'name')
      .sort({ name: 1 })
      .limit(25)
      .lean();

    return interaction.respond(
      badges.map(badge => ({
        name: `${badge.name} | ${badge.category?.name || 'Badge'}`
          .slice(0, 100),
        value: badge._id.toString()
      }))
    );
  },

  async execute(interaction) {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral
    });

    if (!interaction.guildId) {
      return interaction.editReply(
        response('CLAIM UNAVAILABLE', 'Please use this command in the server.')
      );
    }

    const badgeId = interaction.options.getString('badge');
    const proof = interaction.options.getAttachment('proof');
    const messageLink = interaction.options
      .getString('message-link')?.trim() || null;
    const notes = interaction.options.getString('notes') || '';

    if (!/^[a-f0-9]{24}$/i.test(badgeId)) {
      return interaction.editReply(
        response('CLAIM UNAVAILABLE', 'Please select a badge from autocomplete.')
      );
    }

    if (!proof && !messageLink) {
      return interaction.editReply(
        response(
          '♡ PROOF REQUIRED',
          'Please provide either a Discord message link or a screenshot as evidence. You do not need to provide both.'
        )
      );
    }

    if (messageLink && !validMessageLink(messageLink, interaction.guildId)) {
      return interaction.editReply(
        response(
          '♡ INVALID MESSAGE LINK',
          'Please provide a valid Discord message link from this server.'
        )
      );
    }

    const imageType = proof?.contentType?.split(';')[0];

    if (proof && (!IMAGE_TYPES[imageType] || proof.size > MAX_PROOF_SIZE)) {
      return interaction.editReply(
        response(
          '♡ INVALID ATTACHMENT',
          'Please upload a PNG, JPG, WEBP or GIF image under 8 MB.'
        )
      );
    }

    const filter = await getClaimableBadgeFilter();

    const badge = await Badge.findOne({
      ...filter,
      _id: badgeId
    }).populate('category', 'name').lean();

    if (!badge) {
      return interaction.editReply(
        response(
          'CLAIM UNAVAILABLE',
          'This badge is not currently accepting claims.'
        )
      );
    }

    const identity = {
      guildId: interaction.guildId,
      userId: interaction.user.id,
      badgeId: badge._id
    };

    if (await UserBadge.exists(identity)) {
      return interaction.editReply(
        response(
          '♡ ALREADY IN YOUR ARCHIVES',
          'You already own this badge, baddie!'
        )
      );
    }

    
    

    if (await BadgeClaim.exists({ ...identity, active: true })) {
      return interaction.editReply(
        response(
          '♡ CLAIM ALREADY SUBMITTED',
          'You already have a pending claim for this badge.'
        )
      );
    }

    const reviewChannelId =
      process.env.CLAIM_REVIEW_CHANNEL_ID ||
      config.claimReviewChannelId;


    const reviewChannel = reviewChannelId
      ? await interaction.guild.channels.fetch(reviewChannelId)
          .catch(() => null)
      : null;


    if (
      !reviewChannel ||
      !(
        reviewChannel.type === ChannelType.GuildText ||
        reviewChannel.isThread()
      ) ||
      (
        reviewChannel.isThread()
          ? reviewChannel.parent
          : reviewChannel
      )?.permissionsFor(interaction.guild.roles.everyone)
        ?.has('ViewChannel') !== false ||
      (reviewChannel.isThread() &&
        reviewChannel.locked)
    ) {
      return interaction.editReply(
        response(
          'CLAIMS TEMPORARILY UNAVAILABLE',
          'The team review desk is unavailable. Please contact the team.'
        )
      );
    }

    if (reviewChannel.isThread() && reviewChannel.archived) {
      try {
        await reviewChannel.setArchived(
          false,
          'Reopening team review thread for a new badge claim'
        );

        console.log('[CLAIMS] Team review thread reopened.');
      } catch (error) {
        console.error('Failed to reopen claim review thread:', error);

        return interaction.editReply(
          response(
            'CLAIMS TEMPORARILY UNAVAILABLE',
            'The team review desk could not be reopened. Please contact the team by opening a ticket!'
          )
        );
      }
    }

    let claim;

    try {
      claim = await BadgeClaim.create({
        ...identity,
        badgeName: escapeMarkdown(badge.name),
        categoryName: escapeMarkdown(badge.category?.name || 'Uncategorized'),
        proofUrl: proof?.url || null,
        proofFilename: proof?.name || null,
        messageLink,
        notes: escapeMarkdown(notes).slice(0, 1000),
        reviewChannelId: reviewChannel.id
      });
    } catch (error) {
      if (error.code === 11000) {
        return interaction.editReply(
          response(
            '♡ CLAIM ALREADY SUBMITTED',
            'You already have an active claim for this badge.'
          )
        );
      }

      throw error;
    }

    const attachmentName = proof
      ? `proof.${IMAGE_TYPES[imageType]}`
      : null;

    let reviewMessage;

    try {
      const payload = buildClaimReview(claim, attachmentName);

      if (config.claimReviewPingUserId) {
        const { TextDisplayBuilder } = require('discord.js');

        payload.components[0].addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `<@${config.claimReviewPingUserId}> — A new badge claim is ready for review!`
          )
        );

        payload.allowedMentions = {
          parse: [],
          users: [config.claimReviewPingUserId],
          roles: [],
          repliedUser: false
        };
      }

      if (proof) {
        payload.files = [
          new AttachmentBuilder(proof.url, {
            name: attachmentName
          })
        ];
      }

      reviewMessage = await reviewChannel.send(payload);
    } catch (error) {
      console.error('Failed to post claim review:', error);

      await BadgeClaim.updateOne(
        { _id: claim._id, status: 'pending' },
        {
          $set: {
            status: 'cancelled',
            active: false
          }
        }
      );

      return interaction.editReply(
        response(
          '♡ SUBMISSION UNSUCCESSFUL',
          'Your claim could not be delivered. Please try again later or open a ticket with the team.'
        )
      );
    }

    const storedProof = reviewMessage.attachments.first();

    await BadgeClaim.updateOne(
      { _id: claim._id },
      {
        $set: {
          reviewMessageId: reviewMessage.id,
          proofUrl: storedProof?.url || null,
          proofFilename: storedProof?.name || null
        }
      }
    );

    return interaction.editReply(
      response(
        '౨ৎ CLAIM SUBMITTED',
        [
          `Your claim for **${escapeMarkdown(badge.name)}** has been successfully submitted! Please allow at least 24 hours for the team to review your submission.`,
          'Thank you for your patience, baddie! ♡',
        ].join('\n\n')
      )
    );
  }
};
