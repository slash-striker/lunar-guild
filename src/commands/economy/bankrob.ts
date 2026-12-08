import { SlashCommandBuilder, ChatInputCommandInteraction, ButtonBuilder, ButtonStyle, ActionRowBuilder } from 'discord.js';
import { BankRobberyService } from '../../services/economy/bankrobbery.ts';
import { EmbedService } from '../../embeds/index.ts';
import { config } from '../../config/index.ts';
import prisma from '../../database/client.ts';

async function notifyMobilePhoneOwners(
  client: ChatInputCommandInteraction['client'],
  initiatorId: string,
): Promise<number> {
  const phoneOwners = await prisma.inventoryItem.findMany({
    where: { itemId: 'mobilePhone', quantity: { gt: 0 } },
    include: { user: true },
  });
  let notified = 0;
  for (const item of phoneOwners) {
    try {
      const user = await client.users.fetch(item.user.discordId);
      await user.send(`📱 **Bank robbery alert:** ${initiatorId === item.user.discordId ? 'You started' : 'A bank robbery has started'} a bank robbery. Use \`/bankrob\` to join.`);
      notified++;
    } catch (error) {
      console.warn(`Could not notify mobile phone owner ${item.user.discordId}`, error);
    }
  }
  return notified;
}

export default {
  data: new SlashCommandBuilder()
    .setName('bankrob')
    .setDescription('Start or join a bank robbery against another user\'s savings')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('Whose bank to rob (required when starting a robbery)')
        .setRequired(false)
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    try {
      await interaction.deferReply();

      const targetUser = interaction.options.getUser('user');

      // Ensure user exists
      await prisma.user.upsert({
        where: { discordId: interaction.user.id },
        update: {},
        create: {
          discordId: interaction.user.id,
          guildId: interaction.guildId!,
        },
      });

      // Check if there's an active bank robbery
      const activeRobbery = await BankRobberyService.getActiveBankRobbery();

      if (activeRobbery) {
        // User is joining an existing robbery
        const data = JSON.parse(activeRobbery.payload) as { participants: string[]; targetDiscordId?: string };

        if (data.participants.includes(interaction.user.id)) {
          const embed = EmbedService.warning(
            'Already Participating',
            'You are already participating in this bank robbery!'
          );
          return interaction.editReply({ embeds: [embed] });
        }

        const participantCount = await BankRobberyService.joinBankRobbery(interaction.user.id, activeRobbery.id);
        const remainingSlots = config.bankRobberyMaxParticipants - participantCount;
        const targetLine = data.targetDiscordId ? `\n**Target:** <@${data.targetDiscordId}>'s bank` : '';

        const embed = EmbedService.success(
          '🏦 Joined Bank Robbery',
          `You have joined the bank robbery!${targetLine}\n\n` +
          `**Participants:** ${participantCount}/${config.bankRobberyMaxParticipants}\n` +
          `**Remaining Slots:** ${remainingSlots}`
        )
          .setFooter({ text: `User: ${interaction.user.tag}` })
          .setTimestamp();

        await interaction.editReply({ embeds: [embed] });

        // Check if we have enough participants to execute
        if (participantCount >= config.bankrobMinPlayers) {
          const result = await BankRobberyService.executeBankRobbery(activeRobbery.id);
          const targetRef = result.targetDiscordId ? `<@${result.targetDiscordId}>` : 'the target';

          if (result.success) {
            const successEmbed = EmbedService.success(
              '🎉 Bank Robbery Successful!',
              `You cleaned out ${targetRef}'s bank!\n\n` +
              `**Participants:** ${result.participants}\n` +
              `**Loot:** ${(result.loot || 0).toLocaleString()} credits\n` +
              `**Loot per Person:** ${(result.rewardPerPerson || 0).toLocaleString()} credits`
            )
              .setFooter({ text: 'Bank Robbery' })
              .setTimestamp();

            await interaction.followUp({ embeds: [successEmbed] });
          } else if (result.reason === 'no-funds' || result.reason === 'no-target') {
            const emptyEmbed = EmbedService.warning(
              '🏦 Nothing to Steal',
              `${targetRef} no longer has credits in their bank, so the heist was called off.`
            )
              .setFooter({ text: 'Bank Robbery' })
              .setTimestamp();

            await interaction.followUp({ embeds: [emptyEmbed] });
          } else {
            const failEmbed = EmbedService.error(
              '🚔 Bank Robbery Failed',
              `The bank robbery was caught by police!\n\n` +
              `**Participants:** ${result.participants}\n` +
              `**Penalty per Person:** ${(result.penalty || 0).toLocaleString()} credits`
            )
              .setFooter({ text: 'Bank Robbery' })
              .setTimestamp();

            await interaction.followUp({ embeds: [failEmbed] });
          }
        }

        return;
      }

      // Starting a new bank robbery
      if (!targetUser) {
        const embed = EmbedService.error(
          'No Target',
          'You need to choose whose bank to rob: `/bankrob user:@someone`.\n' +
          'You can only rob a user who has credits in their bank.'
        );
        return interaction.editReply({ embeds: [embed] });
      }

      if (targetUser.id === interaction.user.id) {
        const embed = EmbedService.error('Error', 'You cannot rob your own bank.');
        return interaction.editReply({ embeds: [embed] });
      }

      if (targetUser.bot && targetUser.id !== config.botUserId) {
        const embed = EmbedService.error('Error', 'You cannot rob bots.');
        return interaction.editReply({ embeds: [embed] });
      }

      try {
        const session = await BankRobberyService.startBankRobbery(interaction.user.id, targetUser.id);
        const notifiedPhones = await notifyMobilePhoneOwners(interaction.client, interaction.user.id);

        const embed = EmbedService.info(
          '🏦 Bank Robbery Started',
          `You are robbing ${targetUser.toString()}'s bank!\n\n` +
          `**Participants:** 1/${config.bankRobberyMaxParticipants}\n` +
          `**Minimum Required:** ${config.bankrobMinPlayers}\n\n` +
          `Use \`/bankrob\` to join the robbery!` +
          (notifiedPhones > 0 ? `\n\n📱 **${notifiedPhones} Mobile Phone${notifiedPhones === 1 ? '' : 's'}** notified nearby players.` : '')
        )
          .setFooter({ text: `User: ${interaction.user.tag}` })
          .setTimestamp();

        const joinButton = new ButtonBuilder()
          .setCustomId('bankrob_join')
          .setLabel('Join Robbery')
          .setStyle(ButtonStyle.Primary);

        const row = new ActionRowBuilder<ButtonBuilder>()
          .addComponents(joinButton);

        await interaction.editReply({ embeds: [embed], components: [row] });
      } catch (error: any) {
        const embed = EmbedService.error('Error', error.message || 'Failed to start bank robbery');
        await interaction.editReply({ embeds: [embed] });
      }
    } catch (error) {
      console.error('Error in bankrob command:', error);
      const embed = EmbedService.error('Error', 'An error occurred during the bank robbery.');
      await interaction.editReply({ embeds: [embed] });
    }
  },
};
