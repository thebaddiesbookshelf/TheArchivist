const { Client, GatewayIntentBits, Collection, REST, Routes } = require('discord.js');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const config = require('./utils/config');

// Create client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});

client.commands = new Collection();

// Load commands
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
  const filePath = path.join(commandsPath, file);
  const command = require(filePath);
  
  if ('data' in command && 'execute' in command) {
    client.commands.set(command.data.name, command);
    console.log(`✅ Loaded command: ${command.data.name}`);
  } else {
    console.log(`⚠️ Warning: ${file} is missing required "data" or "execute" property.`);
  }
}



// Client ready event
client.once('ready', async () => {
  try { require("./services/tbbWebsiteSync").startTbbWebsiteSync(client); } catch { console.error("[TBB sync] Worker could not start; ordinary bot remains online."); }
  console.log(`✅ Bot is ready! Logged in as ${client.user.displayName}`);
  
  // Register slash commands
  const commands = [];
  for (const command of client.commands.values()) {
    commands.push(command.data.toJSON());
  }

  const rest = new REST().setToken(config.token);

try {
  console.log('🔄 Started refreshing application (/) commands.');

  await rest.put(
    Routes.applicationGuildCommands(config.clientId, config.guildId),
    { body: commands }
  );

  console.log('✅ Successfully reloaded application (/) commands.');
} catch (error) {
  console.error('❌ Error registering commands:', error);
}
});

// Interaction handler
client.on('interactionCreate', async interaction => {
  if (
    interaction.isButton() &&
    interaction.customId.startsWith('badgepanel:')
  ) {
    try {
      const {
        handleBadgePanelInteraction
      } = require('./interactions/badgePanelInteractions');

      await handleBadgePanelInteraction(interaction);
    } catch (error) {
      console.error('Badge panel interaction failed:', error);

      const response = {
        content: 'The archives are temporarily unavailable. Please try again.',
        flags: 64
      };

      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(response);
        } else {
          await interaction.reply(response);
        }
      } catch (replyError) {
        console.error('Badge panel response failed:', replyError);
      }
    }

    return;
  }

  if (
    (interaction.isButton() || interaction.isModalSubmit()) &&
    interaction.customId.startsWith('claim:')
  ) {
    try {
      const {
        handleClaimInteraction
      } = require('./interactions/claimInteractions');

      await handleClaimInteraction(interaction);
    } catch (error) {
      console.error('Claim interaction error:', error);

      const response = {
        content: 'There was an error processing this claim.',
        flags: 64
      };

      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(response);
        } else {
          await interaction.reply(response);
        }
      } catch (replyError) {
        console.error('Claim error response failed:', replyError);
      }
    }

    return;
  }

  // Handle autocomplete
  if (interaction.isAutocomplete()) {
    const command = client.commands.get(interaction.commandName);

    if (!command || !command.autocomplete) {
      return;
    }

    try {
      await command.autocomplete(interaction);
    } catch (error) {
      console.error(`❌ Error handling autocomplete for ${interaction.commandName}:`, error);

      if (!interaction.responded && !interaction.replied) {
  try {
    await interaction.respond([]);
  } catch {
    // Ignore if the interaction has already been handled.
  }
}
    }

    return;
  }

  // Handle regular slash commands
  if (!interaction.isChatInputCommand()) return;

  const command = client.commands.get(interaction.commandName);

  if (!command) {
    console.error(`❌ No command matching ${interaction.commandName} was found.`);
    return;
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(`❌ Error executing ${interaction.commandName}:`, error);

    const errorMessage = {
      content: '❌ There was an error while executing this command!',
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(errorMessage);
    } else {
      await interaction.reply(errorMessage);
    }
  }
});

// Error handling
process.on('unhandledRejection', error => {
  console.error('❌ Unhandled promise rejection:', error);
});

// Login
async function startBot() {
  const required = [
    'token',
    'clientId',
    'guildId',
    'mongoUri'
  ];

  const missing = required.filter(key => !config[key]);

  if (missing.length) {
    throw new Error(
      `Missing required configuration: ${missing.join(', ')}`
    );
  }

  if (!config.claimReviewChannelId) {
    console.warn('[CONFIG] Claim review channel is not configured.');
  }

  await mongoose.connect(config.mongoUri);
  console.log('[READY] Connected to MongoDB');

  const BadgeClaim = require('./models/BadgeClaim');
  const UserBadge = require('./models/UserBadge');

  await BadgeClaim.createIndexes();
  await UserBadge.createIndexes();

  console.log('[READY] Badge ownership and claim indexes verified');

  const {
    recoverInterruptedClaims
  } = require('./services/claimRecovery');

  await recoverInterruptedClaims(config.guildId);

  await client.login(config.token);
}

startBot().catch(error => {
  console.error('[STARTUP FAILED]', error);
  process.exit(1);
});