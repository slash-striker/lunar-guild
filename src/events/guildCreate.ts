import { Events, Guild, Routes } from 'discord.js';
import { client, commands, commandsReady } from '../index.ts';

export default {
  name: Events.GuildCreate,
  async execute(guild: Guild) {
    try {
      // Wait for the command loader so a newly joined server gets every command.
      await commandsReady;

      const applicationId = client.user?.id;
      if (!applicationId || commands.size === 0) return;

      const body = [...commands.values()].map((command: any) => command.data.toJSON());
      await client.rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body });
      console.log(`Registered ${body.length} commands in ${guild.id}`);
    } catch (error) {
      console.error(`Could not register commands in guild ${guild.id}:`, error);
    }
  },
};
