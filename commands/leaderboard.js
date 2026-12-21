const { embedToPanel } = require('../utils/imagePanels');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  AttachmentBuilder
} = require('discord.js');

const UserBadge = require('../models/UserBadge');
const canvasGenerator = require('../utils/canvasGenerator');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the top badge collectors in The Baddies Bookshelf.'),

  async execute(interaction) {
    await interaction.deferReply({ flags: 64 });

    try {
      const leaderboard = await UserBadge.aggregate([
        {
          $match: {
            guildId: interaction.guild.id
          }
        },
        {
          $group: {
            _id: '$userId',
            badgeCount: { $sum: 1 }
          }
        },
        {
          $sort: {
            badgeCount: -1,
            _id: 1
          }
        },
        {
          $project: {
            _id: 0,
            userId: '$_id',
            badgeCount: 1
          }
        }
      ]);

      if (!leaderboard.length) {
        return interaction.editReply({
          content: 'No badges have been awarded yet.'
        });
      }

      const topTen = leaderboard.slice(0, 10);

      const userRank =
        leaderboard.findIndex(
          entry => entry.userId === interaction.user.id
        ) + 1;

      const userBadgeCount =
        leaderboard.find(entry => entry.userId === interaction.user.id)?.badgeCount || 0;
                    const leaderboardData = await Promise.all(
        topTen.map(async (entry, index) => {
          let username = 'Unknown User';

          try {
            const member =
              await interaction.guild.members.fetch(entry.userId);

            // Always use the Discord username instead of the server nickname.
            username = member.user.username;
          } catch {
            try {
              const user =
                await interaction.client.users.fetch(entry.userId);

              username = user.username;
            } catch {}
          }

          return {
            rank: index + 1,
            username,
            badgeCount: entry.badgeCount
          };
        })
      );

      const imageBuffer =
        await canvasGenerator.generateLeaderboardCard(
          leaderboardData,
          userRank,
          userBadgeCount,
          interaction.user.displayName
        );

      const attachment = new AttachmentBuilder(imageBuffer, {
        name: 'leaderboard.png'
      });

      const embed = new EmbedBuilder()
        .setColor('#FF1493')
        .setTitle('౨ৎ Badge Leaderboard')
        .setDescription(
          'The current top badge collectors in **The Baddies Bookshelf**.'
        )
        .setThumbnail(interaction.guild.iconURL())
        .setImage('attachment://leaderboard.png')
        .setTimestamp();

      await interaction.editReply({
        ...embedToPanel(embed, attachment.name),
        files: [attachment]
      });
          } catch (error) {
      console.error('Leaderboard error:', error);

      await interaction.editReply({
        content:
          '❌ An error occurred while loading the leaderboard.'
      });
    }
  }
};