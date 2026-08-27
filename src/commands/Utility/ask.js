import { SlashCommandBuilder } from 'discord.js';
import axios from 'axios';
import { createEmbed } from '../../utils/embeds.js';
import { withErrorHandling, createError, ErrorTypes } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

// Google Gemini API (free tier — no card required). Get a key at
// https://aistudio.google.com/app/apikey and set GEMINI_API_KEY in your
// environment. gemini-flash-lite-latest is a Google-maintained alias that
// always points at their current lightweight Flash model, so it keeps
// working even as Google retires specific dated model versions.
// Override with GEMINI_MODEL if you want to pin a specific model instead.
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const GEMINI_API_URL = (model) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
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

        if (!process.env.GEMINI_API_KEY) {
            throw createError(
                'GEMINI_API_KEY is not configured',
                ErrorTypes.CONFIGURATION,
                'The AI assistant is not configured yet. An admin needs to set `GEMINI_API_KEY` in the bot\'s environment variables (get a free key at aistudio.google.com/app/apikey).',
            );
        }

        let reply;
        try {
            const response = await axios.post(
                GEMINI_API_URL(DEFAULT_MODEL),
                {
                    system_instruction: {
                        parts: [
                            {
                                text: 'You are a helpful, concise assistant embedded in a Discord server. Keep answers focused and under 1500 characters unless asked for detail.',
                            },
                        ],
                    },
                    contents: [
                        {
                            role: 'user',
                            parts: [{ text: question }],
                        },
                    ],
                    generationConfig: {
                        maxOutputTokens: 700,
                        temperature: 0.7,
                    },
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': process.env.GEMINI_API_KEY,
                    },
                    timeout: 20000,
                },
            );

            reply = response.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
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
                status === 400
                    ? 'The AI service rejected the request. Please ask an admin to check `GEMINI_API_KEY`.'
                    : status === 429
                      ? 'The AI service is rate-limited right now (free tier has daily/per-minute limits). Please try again in a moment.'
                      : 'The AI service failed to respond. Please try again shortly.';

            throw createError(
                `Gemini request failed: ${err.message}`,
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
