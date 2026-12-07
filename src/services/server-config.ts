import prisma from '../database/client.ts';
import { config } from '../config/index.ts';

export type ChannelConfigKey =
  | 'economyChannelId'
  | 'levelUpChannelId'
  | 'welcomeChannelId'
  | 'boosterChannelId'
  | 'leaveChannelId';

export type GuildChannels = Record<ChannelConfigKey, string>;

export const CHANNEL_KEYS: ChannelConfigKey[] = [
  'economyChannelId',
  'levelUpChannelId',
  'welcomeChannelId',
  'boosterChannelId',
  'leaveChannelId',
];

const cache = new Map<string, GuildChannels>();

function emptyChannels(): GuildChannels {
  return {
    economyChannelId: '',
    levelUpChannelId: '',
    welcomeChannelId: '',
    boosterChannelId: '',
    leaveChannelId: '',
  };
}

function defaultChannels(guildId: string): GuildChannels {
  // The original guild keeps the hard-coded channel IDs from the config file.
  // Every other guild starts empty until an admin runs /config.
  if (guildId !== config.guildId) return emptyChannels();
  return {
    economyChannelId: config.economyChannelId,
    levelUpChannelId: config.levelUpChannelId,
    welcomeChannelId: config.welcomeChannelId,
    boosterChannelId: config.boosterChannelId,
    leaveChannelId: config.leaveChannelId,
  };
}

function pickChannels(row: GuildChannels): GuildChannels {
  return {
    economyChannelId: row.economyChannelId,
    levelUpChannelId: row.levelUpChannelId,
    welcomeChannelId: row.welcomeChannelId,
    boosterChannelId: row.boosterChannelId,
    leaveChannelId: row.leaveChannelId,
  };
}

export class ServerConfigService {
  /** Loads (or creates) the configuration row for a guild and fills the cache. */
  static async ensure(guildId: string): Promise<GuildChannels> {
    const cached = cache.get(guildId);
    if (cached) return cached;

    const defaults = defaultChannels(guildId);
    const row = await prisma.serverConfig.upsert({
      where: { guildId },
      update: {},
      create: {
        guildId,
        ...defaults,
        botOwnerId: config.botOwnerIds[0],
      },
    });

    const channels = pickChannels(row);
    cache.set(guildId, channels);
    return channels;
  }

  /** Synchronous read used where an awaited call is not possible. */
  static getCached(guildId: string): GuildChannels {
    return cache.get(guildId) ?? defaultChannels(guildId);
  }

  static async getChannel(guildId: string, key: ChannelConfigKey): Promise<string> {
    const channels = await this.ensure(guildId);
    return channels[key];
  }

  static async setChannels(guildId: string, patch: Partial<GuildChannels>): Promise<GuildChannels> {
    const defaults = defaultChannels(guildId);
    const row = await prisma.serverConfig.upsert({
      where: { guildId },
      update: patch,
      create: {
        guildId,
        ...defaults,
        ...patch,
        botOwnerId: config.botOwnerIds[0],
      },
    });

    const channels = pickChannels(row);
    cache.set(guildId, channels);
    return channels;
  }

  static async loadAll(guildIds: string[]): Promise<void> {
    await Promise.all(guildIds.map((guildId) => this.ensure(guildId)));
  }

  static invalidate(guildId: string): void {
    cache.delete(guildId);
  }
}
