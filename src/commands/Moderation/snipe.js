import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { createEmbed, errorEmbed, infoEmbed } from '../../utils/embeds.js';
import { withErrorHandling } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getDeletedMessages } from '../../services/snipeStore.js';

export default {
    data: new SlashCommandBuilder()
        .setName('snipe')
        .setDescription('Show recently deleted messages in this channel (staff only)')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
        .addIntegerOption((option) =>
            option
                .setName('number')
                .setDescription('Which deleted message to show: 1 = most recent (max 10)')
                .setMinValue(1)
                .setMaxValue(10),
        ),

    execute: withErrorHandling(async (interaction, config, client) => {
        // Ephemeral: only the person who ran the command sees the result.
        const deferred = await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
        if (!deferred) return;

        if (!interaction.inGuild()) {
            await InteractionHelper.safeEditReply(interaction, {
                embeds: [errorEmbed('Server only', 'This command can only be used inside a server.')],
            });
            return;
        }

        // setDefaultMemberPermissions can be overridden by server admins in
        // Discord's settings, so check again here.
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
            await InteractionHelper.safeEditReply(interaction, {
                embeds: [errorEmbed('Permission denied', 'You need the **Manage Messages** permission to use this command.')],
            });
            return;
        }

        const requested = interaction.options.getInteger('number') ?? 1;
        const deleted = getDeletedMessages(interaction.channelId);

        if (deleted.length === 0) {
            await InteractionHelper.safeEditReply(interaction, {
                embeds: [
                    infoEmbed(
                        'Nothing to snipe',
                        'No deleted messages are recorded for this channel. I only record messages that were deleted while I was online, and the list resets whenever I restart.',
                    ),
                ],
            });
            return;
        }

        if (requested > deleted.length) {
            await InteractionHelper.safeEditReply(interaction, {
                embeds: [
                    infoEmbed(
                        'Not that many recorded',
                        `Only ${deleted.length} deleted message${deleted.length === 1 ? ' is' : 's are'} recorded for this channel right now.`,
                    ),
                ],
            });
            return;
        }

        const item = deleted[requested - 1];
        const sentUnix = item.sentAt ? Math.floor(item.sentAt / 1000) : null;
        const deletedUnix = Math.floor(item.deletedAt / 1000);

        // Note: TitanBot's embed helper strips emoji, ignores timestamps, and only
        // shows footers that mention words like "expires", so the position goes
        // in the title and the footer is worded to be shown.
        const embed = createEmbed({
            title: `Deleted message (${requested} of ${deleted.length})`,
            description: item.content || '*(no text — attachment only)*',
            color: 'primary',
            footer: { text: 'Records expire 24 hours after deletion' },
        }).setAuthor({
            name: item.authorName,
            ...(item.authorAvatarUrl ? { iconURL: item.authorAvatarUrl } : {}),
        });

        const fields = [];
        if (item.authorId) fields.push({ name: 'Author', value: `<@${item.authorId}> (\`${item.authorId}\`)`, inline: true });
        if (sentUnix) fields.push({ name: 'Sent', value: `<t:${sentUnix}:R>`, inline: true });
        fields.push({ name: 'Deleted', value: `<t:${deletedUnix}:R>`, inline: true });
        if (item.attachmentCount > 0) {
            fields.push({ name: 'Attachments', value: `${item.attachmentCount} file(s) were attached`, inline: true });
        }
        embed.addFields(fields);

        await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
    }, { command: 'snipe' }),
};
