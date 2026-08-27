"""
bot.py
------
Main entrypoint for the Discord bot.

Responsibilities:
- Load configuration (token, API keys) from environment variables.
- Configure Gateway intents.
- Instantiate the bot and load all feature cogs.
- Provide a global error handler for command errors.
- Sync application (slash) commands on startup.

Run with:
    python bot.py
"""

import asyncio
import logging
import os
import sys
import traceback

import discord
from discord.ext import commands
from dotenv import load_dotenv

load_dotenv()

DISCORD_TOKEN = os.getenv("DISCORD_TOKEN")
COMMAND_PREFIX = os.getenv("COMMAND_PREFIX", "!")

if not DISCORD_TOKEN:
    print("ERROR: DISCORD_TOKEN is not set. Copy .env.example to .env and fill it in.")
    sys.exit(1)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("bot")

# ---------------------------------------------------------------------------
# Intents
# ---------------------------------------------------------------------------
# message_content and members are privileged intents and must also be
# enabled in the Discord Developer Portal for your application.
intents = discord.Intents.default()
intents.message_content = True
intents.members = True
intents.guilds = True
intents.presences = False


class ModBot(commands.Bot):
    """Custom Bot subclass that handles cog loading and startup hooks."""

    def __init__(self):
        super().__init__(
            command_prefix=commands.when_mentioned_or(COMMAND_PREFIX),
            intents=intents,
            help_command=commands.DefaultHelpCommand(),
        )

    async def setup_hook(self):
        """
        Called automatically by discord.py once, before the bot connects
        to the Gateway. Used here to load all cogs and sync slash commands.
        """
        cogs_dir = os.path.join(os.path.dirname(__file__), "cogs")
        for filename in sorted(os.listdir(cogs_dir)):
            if filename.endswith(".py") and not filename.startswith("_"):
                extension = f"cogs.{filename[:-3]}"
                try:
                    await self.load_extension(extension)
                    logger.info("Loaded extension: %s", extension)
                except Exception:
                    logger.error("Failed to load extension %s", extension)
                    traceback.print_exc()

        # Sync slash commands globally. For faster iteration during
        # development, sync to a single test guild instead:
        #   guild = discord.Object(id=YOUR_TEST_GUILD_ID)
        #   self.tree.copy_global_to(guild=guild)
        #   await self.tree.sync(guild=guild)
        try:
            synced = await self.tree.sync()
            logger.info("Synced %d application command(s).", len(synced))
        except Exception:
            logger.error("Failed to sync application commands.")
            traceback.print_exc()

    async def on_ready(self):
        """Fired when the bot has successfully connected to Discord."""
        logger.info("Logged in as %s (ID: %s)", self.user, self.user.id)
        logger.info("Connected to %d guild(s).", len(self.guilds))
        await self.change_presence(
            activity=discord.Activity(
                type=discord.ActivityType.watching, name="over the server"
            )
        )

    async def on_command_error(self, ctx: commands.Context, error: commands.CommandError):
        """
        Global error handler for prefix ("text") commands.

        Slash-command errors are handled separately per-cog via
        app_commands error handlers where needed.
        """
        if isinstance(error, commands.CommandNotFound):
            return  # Silently ignore unknown commands.

        if isinstance(error, commands.MissingPermissions):
            await ctx.send(
                f"🚫 You lack the required permission(s): "
                f"`{', '.join(error.missing_permissions)}`"
            )
            return

        if isinstance(error, commands.BotMissingPermissions):
            await ctx.send(
                f"🚫 I lack the required permission(s): "
                f"`{', '.join(error.missing_permissions)}`"
            )
            return

        if isinstance(error, commands.MissingRequiredArgument):
            await ctx.send(f"⚠️ Missing required argument: `{error.param.name}`")
            return

        if isinstance(error, commands.BadArgument):
            await ctx.send(f"⚠️ Bad argument: {error}")
            return

        if isinstance(error, commands.CommandOnCooldown):
            await ctx.send(
                f"⏳ This command is on cooldown. Try again in {error.retry_after:.1f}s."
            )
            return

        if isinstance(error, commands.CheckFailure):
            await ctx.send("🚫 You don't have permission to run this command.")
            return

        # Anything else: log full traceback for debugging, tell the user
        # something went wrong without leaking internals.
        logger.error("Unhandled command error in %s:", ctx.command, exc_info=error)
        await ctx.send("❌ An unexpected error occurred while running that command.")


async def main():
    """Create the bot instance and start it."""
    bot = ModBot()
    async with bot:
        await bot.start(DISCORD_TOKEN)


if __name__ == "__main__":
    asyncio.run(main())
