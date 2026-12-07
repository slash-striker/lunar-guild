import { Events, GuildMember } from 'discord.js';
import { EmbedService } from '../embeds/index.ts';
import { ServerConfigService } from '../services/server-config.ts';
import { claimNotification } from '../services/notification-dedupe.ts';

export default {
  name: Events.GuildMemberRemove,
  async execute(member: GuildMember) {
    // Guard against duplicate gateway deliveries sending the same embed twice.
    if (!claimNotification(`leave:${member.guild.id}:${member.id}`)) return;

    try {
      // Send leave embed to the channel configured for this server
      const channelId = await ServerConfigService.getChannel(member.guild.id, 'leaveChannelId');
      if (channelId) {
        const channel = await member.guild.channels.fetch(channelId).catch(() => null);
        if (!channel?.isSendable()) {
          console.error(`Leave channel ${channelId} was not found or is not sendable`);
        } else {
          const embed = EmbedService.info(
            '👋 Member Left',
            `**Username:** ${member.user.username}\n` +
            `**Display Name:** ${member.displayName}\n\n` +
            `We'll miss you!`
          )
            .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
            .setFooter({ text: `User ID: ${member.id}` })
            .setTimestamp();

          await channel.send({ embeds: [embed] });
        }
      }

      // Send DM to user
      try {
        const dmEmbed = EmbedService.info(
          '👋 Goodbye!',
          `Hi ${member.user.username}!\n\n` +
          `We're sad to see you leave **${member.guild.name}**.\n\n` +
          `If you ever want to come back, you'll always be welcome!\n\n` +
          `Take care!`
        )
          .setThumbnail(member.guild.iconURL({ size: 256 }))
          .setTimestamp();

        await member.send({ embeds: [dmEmbed] });
      } catch (dmError) {
        console.error('Could not send DM to user (DMs may be disabled):', dmError);
      }
    } catch (error) {
      console.error('Error in guildMemberRemove event:', error);
    }
  },
};
