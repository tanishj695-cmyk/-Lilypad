/**
 * Short-lived, in-memory record of recently deleted messages, used by /snipe.
 *
 * Nothing here touches the database: entries live only in RAM, are capped per
 * channel, expire after 24 hours, and are wiped whenever the bot restarts.
 */

const MAX_MESSAGES_PER_CHANNEL = 10;
const MAX_TRACKED_CHANNELS = 500;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CONTENT_LENGTH = 1500;

// channelId -> array of entries, newest first
const deletedByChannel = new Map();

/**
 * Remember a deleted message. Bot messages, partial (uncached) messages and
 * empty messages are ignored.
 * @param {import('discord.js').Message} message
 * @returns {boolean} true if the message was stored
 */
export function recordDeletedMessage(message) {
    if (!message || !(message.guildId ?? message.guild?.id) || !message.channelId) return false;
    if (message.partial || message.author?.bot) return false;

    const content = (message.content ?? '').trim();
    const attachmentCount = message.attachments?.size ?? 0;
    if (!content && attachmentCount === 0) return false;

    const entry = {
        content: content.length > MAX_CONTENT_LENGTH
            ? `${content.slice(0, MAX_CONTENT_LENGTH - 1)}…`
            : content,
        authorId: message.author?.id ?? null,
        authorName: message.member?.displayName ?? message.author?.username ?? 'Unknown user',
        authorAvatarUrl: message.author?.displayAvatarURL?.() ?? null,
        sentAt: message.createdTimestamp ?? null,
        deletedAt: Date.now(),
        attachmentCount,
    };

    const entries = deletedByChannel.get(message.channelId) ?? [];
    // Re-insert the key so the most recently active channels are evicted last.
    deletedByChannel.delete(message.channelId);
    entries.unshift(entry);
    if (entries.length > MAX_MESSAGES_PER_CHANNEL) entries.length = MAX_MESSAGES_PER_CHANNEL;
    deletedByChannel.set(message.channelId, entries);

    while (deletedByChannel.size > MAX_TRACKED_CHANNELS) {
        deletedByChannel.delete(deletedByChannel.keys().next().value);
    }
    return true;
}

/**
 * Get a channel's recently deleted messages, newest first, dropping any that
 * are older than 24 hours.
 * @param {string} channelId
 * @returns {Array<object>}
 */
export function getDeletedMessages(channelId) {
    const entries = deletedByChannel.get(channelId);
    if (!entries) return [];

    const cutoff = Date.now() - MAX_AGE_MS;
    const fresh = entries.filter((entry) => entry.deletedAt >= cutoff);
    if (fresh.length !== entries.length) {
        if (fresh.length === 0) deletedByChannel.delete(channelId);
        else deletedByChannel.set(channelId, fresh);
    }
    return fresh;
}
