import {
  ChannelType,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { EmbedService } from '../../embeds/index.ts';
import { isOwner } from '../../config/index.ts';
import {
  CHANNEL_KEYS,
  ServerConfigService,
  type ChannelConfigKey,
  type GuildChannels,
} from '../../services/server-config.ts';

const CHANNEL_LABELS: Record<ChannelConfigKey, string> = {
  economyChannelId: 'Economy',
  levelUpChannelId: 'Level up',
  welcomeChannelId: 'Welcome',
  boosterChannelId: 'Booster',
  leaveChannelId: 'Leave',
};

const CHANNEL_OPTIONS: Array<{ option: string; key: ChannelConfigKey; description: string }> = [
  { option: 'economy', key: 'economyChannelId', description: 'Channel where economy and game commands work' },
  { option: 'level-up', key: 'levelUpChannelId', description: 'Channel for level-up announcements' },
  { option: 'welcome', key: 'welcomeChannelId', description: 'Channel for welcome messages' },
  { option: 'booster', key: 'boosterChannelId', description: 'Channel for booster announcements' },
  { option: 'leave', key: 'leaveChannelId', description: 'Channel for member leave messages' },
];

function renderChannels(channels: GuildChannels): string {
  return CHANNEL_KEYS
    .map((key) => `**${CHANNEL_LABELS[key]}:** ${channels[key] ? `<#${channels[key]}>` : '*Not set*'}`)
    .join('\n');
}

function canConfigure(interaction: ChatInputCommandInteraction): boolean {
  if (isOwner(interaction.user.id)) return true;
  if (interaction.guild?.ownerId === interaction.user.id) return true;
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

export default {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configure Lunar Guild Bot for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(subcommand =>
      subcommand
        .setName('view')
        .setDescription('Show this server\'s current bot settings')
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName('channels')
        .setDescription('Set the channels the bot uses in this server')
        .addChannelOption(option =>
          option
            .setName(CHANNEL_OPTIONS[0].option)
            .setDescription(CHANNEL_OPTIONS[0].description)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addChannelOption(option =>
          option
            .setName(CHANNEL_OPTIONS[1].option)
            .setDescription(CHANNEL_OPTIONS[1].description)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addChannelOption(option =>
          option
            .setName(CHANNEL_OPTIONS[2].option)
            .setDescription(CHANNEL_OPTIONS[2].description)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addChannelOption(option =>
          option
            .setName(CHANNEL_OPTIONS[3].option)
            .setDescription(CHANNEL_OPTIONS[3].description)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addChannelOption(option =>
          option
            .setName(CHANNEL_OPTIONS[4].option)
            .setDescription(CHANNEL_OPTIONS[4].description)
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guildId) {
      return interaction.reply({
        embeds: [EmbedService.error('Server Only', 'This command can only be used inside a server.')],
        ephemeral: true,
      });
    }

    if (!canConfigure(interaction)) {
      return interaction.reply({
        embeds: [EmbedService.error('Permission Denied', 'Only the server owner or an administrator can change these settings.')],
        ephemeral: true,
      });
    }

    try {
      const subcommand = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (subcommand === 'view') {
        const channels = await ServerConfigService.ensure(guildId);
        return interaction.reply({
          embeds: [
            EmbedService.info('⚙️ Server Configuration', renderChannels(channels))
              .setFooter({ text: `Server: ${guildId}` }),
          ],
          ephemeral: true,
        });
      }

      if (subcommand === 'channels') {
        const patch: Partial<GuildChannels> = {};
        for (const { option, key } of CHANNEL_OPTIONS) {
          const channel = interaction.options.getChannel(option, false);
          if (channel) patch[key] = channel.id;
        }

        if (Object.keys(patch).length === 0) {
          return interaction.reply({
            embeds: [EmbedService.warning('Nothing To Update', 'Pick at least one channel to set.')],
            ephemeral: true,
          });
        }

        const channels = await ServerConfigService.setChannels(guildId, patch);

        return interaction.reply({
          embeds: [
            EmbedService.success('⚙️ Server Configuration Updated', renderChannels(channels))
              .setFooter({ text: `Updated by ${interaction.user.tag}` })
              .setTimestamp(),
          ],
        });
      }
    } catch (error) {
      console.error('Error in config command:', error);
      const embed = EmbedService.error('Error', 'An error occurred while updating the server configuration.');
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ embeds: [embed] });
      } else {
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
    }
  },
};
