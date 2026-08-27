import { SlashCommandBuilder } from 'discord.js';
import axios from 'axios';
import { createEmbed } from '../../utils/embeds.js';
import { withErrorHandling, createError, ErrorTypes } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const MAX_REPLY_LENGTH = 4000; // stay under Discord's 4096 embed description limit

export default {
    data: new SlashCommandBuilder()
        .setName('ask')
        .setDescription('Ask the AI assistant a question.')
        .addStringOption((option) =>
            option
                .setName('question')
                .setDescription('What do you want to ask?')
                .setRequired(true),
        ),

    execute: withErrorHandling(async (interaction, config, client) => {
        const deferred = await InteractionHelper.safeDefer(interaction);
        if (!deferred) return;

        const question = interaction.options.getString('question', true);

        if (!process.env.OPENAI_API_KEY) {
            throw createError(
                'OPENAI_API_KEY is not configured',
                ErrorTypes.CONFIGURATION,
                'The AI assistant is not configured yet. An admin needs to set `OPENAI_API_KEY` in the bot\'s environment variables.',
            );
        }

        let reply;
        try {
            const response = await axios.post(
                OPENAI_API_URL,
                {
                    model: DEFAULT_MODEL,
                    messages: [
                        {
                            role: 'system',
                            content:
                                'You are a helpful, concise assistant embedded in a Discord server. Keep answers focused and under 1500 characters unless asked for detail.',
                        },
                        { role: 'user', content: question },
                    ],
                    max_tokens: 700,
                    temperature: 0.7,
                },
                {
                    headers: {
                        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
                        'Content-Type': 'application/json',
                    },
                    timeout: 20000,
                },
            );

            reply = response.data?.choices?.[0]?.message?.content?.trim();
            if (!reply) {
                throw createError(
                    'AI response was empty',
                    ErrorTypes.NETWORK,
                    'The AI service returned an empty response. Please try again.',
                );
            }
        } catch (err) {
            if (err?.context?.errorCode) throw err; // already a typed TitanBotError from above

            const status = err.response?.status;
            const userMessage =
                status === 401
                    ? 'The AI service rejected the configured API key. Please ask an admin to check `OPENAI_API_KEY`.'
                    : status === 429
                      ? 'The AI service is rate-limited right now. Please try again in a moment.'
                      : 'The AI service failed to respond. Please try again shortly.';

            throw createError(
                `OpenAI request failed: ${err.message}`,
                ErrorTypes.NETWORK,
                userMessage,
                { status },
            );
        }

        if (reply.length > MAX_REPLY_LENGTH) {
            reply = `${reply.slice(0, MAX_REPLY_LENGTH)}…`;
        }

        const embed = createEmbed({
            title: '🤖 AI Assistant',
            description: reply,
            color: 'primary',
            footer: { text: `Asked by ${interaction.user.username}` },
            timestamp: true,
        }).addFields({ name: 'Question', value: question.slice(0, 1024) });

        await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
    }, { command: 'ask' }),
};
