import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  ComponentType,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import { WorkService } from '../../services/economy/work.ts';
import { EconomyService } from '../../services/economy/index.ts';
import { CooldownService } from '../../services/cooldowns/index.ts';
import { EmbedService } from '../../embeds/index.ts';
import { InventoryService } from '../../services/inventory/index.ts';

const WORK_TIMEOUT_MS = 60_000;

type ShiftResult = Awaited<ReturnType<typeof WorkService.work>>;

function buildShiftEmbed(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  result: ShiftResult,
  usedItems: string[],
): EmbedBuilder {
  const title = `Work - ${interaction.user.username}`;
  let description = '';

  if (result.outcome === 'late') {
    description = `You worked as a **${result.jobName}** but you showed up late!\n`;
    description += `You were paid half your usual wage and earned 🪙**${result.salary.toLocaleString()} Credits**.\n\n`;
    description += `_Buy a coffee from the shop to prevent this from happening again!_`;
  } else {
    description = `You worked as a **${result.jobName}** and earned **${result.salary.toLocaleString()} credits**!`;

    if (result.promoted) {
      description += `\n\n🎉 **PROMOTION!** You've unlocked **${result.newJobName}**!\n`;
      description += `Use \`/job-list\` to view your career path and \`/job-apply\` to apply for your new job!`;
    }

    if (result.outcome === 'early') {
      description += `\n⚡ You arrived early and earned 2x salary!`;
    }
  }

  if (usedItems.length > 0) {
    description += `\n\n🧰 Items used: **${usedItems.join(' + ')}**`;
  }

  return EmbedService.success(title, description)
    .setFooter({ text: `User: ${interaction.user.tag} • Shifts: ${result.promoted ? '?' : 'current'}` })
    .setTimestamp();
}

async function runShift(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  reply: (embed: EmbedBuilder) => Promise<unknown>,
): Promise<void> {
  // Consumables are checked and removed before applying their effects.
  const hasCoffee = await InventoryService.hasItem(interaction.user.id, 'coffee');
  const hasEnergyDrink = await InventoryService.hasItem(interaction.user.id, 'energyDrink');
  const usedItems: string[] = [];
  if (hasCoffee) {
    await InventoryService.removeItem(interaction.user.id, 'coffee');
    usedItems.push('☕ Coffee');
  }
  if (hasEnergyDrink) {
    await InventoryService.removeItem(interaction.user.id, 'energyDrink');
    usedItems.push('🥤 Energy Drink');
  }

  const result = await WorkService.work(interaction.user.id, hasCoffee, hasEnergyDrink);
  await CooldownService.setCooldown(interaction.user.id, 'work');

  await reply(buildShiftEmbed(interaction, result, usedItems));
}

export default {
  data: new SlashCommandBuilder()
    .setName('work')
    .setDescription('Work to earn credits'),

  async execute(interaction: ChatInputCommandInteraction) {
    try {
      await interaction.deferReply();

      // Check cooldown
      const cooldown = await CooldownService.checkCooldown(interaction.user.id, 'work');

      if (cooldown !== null) {
        return interaction.editReply({
          embeds: [EmbedService.warning('Cooldown Active', `You can work again in **${cooldown}**`)],
        });
      }

      const account = await EconomyService.getBalance(interaction.user.id);
      const shiftNumber = account.workShifts + 1;

      const workId = `work_start_${interaction.user.id}`;
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(workId)
          .setLabel('Work')
          .setEmoji('🔨')
          .setStyle(ButtonStyle.Primary),
      );

      const prompt = await interaction.editReply({
        embeds: [
          EmbedService.info(
            `🔨 Shift #${shiftNumber}`,
            `Press **Work** within ${WORK_TIMEOUT_MS / 1000} seconds to actually work your shift.\n\n` +
            `_You only get paid once you start working._`,
          ),
        ],
        components: [row],
      });

      const collector = prompt.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: WORK_TIMEOUT_MS,
      });

      let completed = false;
      collector.on('collect', async button => {
        if (button.user.id !== interaction.user.id) {
          await button.reply({ content: 'This is not your shift.', ephemeral: true });
          return;
        }
        if (completed) return;
        completed = true;
        collector.stop('worked');

        await button.deferUpdate();
        try {
          await runShift(button, (embed) => button.message.edit({ embeds: [embed], components: [] }));
        } catch (error) {
          console.error('Error in work command:', error);
          await button.message
            .edit({ embeds: [EmbedService.error('Error', 'An error occurred while processing your work.')], components: [] })
            .catch(() => undefined);
        }
      });

      collector.on('end', async () => {
        if (completed) return;
        try {
          await prompt.edit({
            embeds: [
              EmbedService.warning('⌛ Shift Missed', 'You did not press Work in time. Run `/work` again to try again.'),
            ],
            components: [],
          });
        } catch (error) {
          console.error('Could not close the work prompt:', error);
        }
      });
    } catch (error) {
      console.error('Error in work command:', error);
      const embed = EmbedService.error('Error', 'An error occurred while processing your work.');
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ embeds: [embed] });
      } else {
        await interaction.reply({ embeds: [embed], ephemeral: true });
      }
    }
  },
};
