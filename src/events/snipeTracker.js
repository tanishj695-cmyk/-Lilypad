import { Events } from 'discord.js';
import { recordDeletedMessage } from '../services/snipeStore.js';

// Runs alongside the existing messageDelete.js handler (the event loader
// registers every file in this folder separately), so nothing else changes.
export default {
    name: Events.MessageDelete,
    once: false,

    async execute(message) {
        recordDeletedMessage(message);
    },
};
