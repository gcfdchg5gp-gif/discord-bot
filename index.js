const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  PermissionFlagsBits,
  REST,
  Routes,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

const shifts = new Map(); // userId -> startTimestamp
const minutes = new Map(); // userId -> minutes

const commands = [
  new SlashCommandBuilder()
    .setName('sluzba')
    .setDescription('Otvorí panel pre službu'),
  new SlashCommandBuilder()
    .setName('shift')
    .setDescription('Začne alebo ukončí smenu'),
  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Rebríček odslúženého času'),
  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Vyhodí člena zo servera')
    .addUserOption((o) =>
      o.setName('user').setDescription('Používateľ').setRequired(true)
    )
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),
  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Zabanuje člena zo servera')
    .addUserOption((o) =>
      o.setName('user').setDescription('Používateľ').setRequired(true)
    )
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Dá členovi timeout v minútach')
    .addUserOption((o) =>
      o.setName('user').setDescription('Používateľ').setRequired(true)
    )
    .addIntegerOption((o) =>
      o
        .setName('minutes')
        .setDescription('Trvanie v minútach')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(40320)
    )
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
].map((cmd) => cmd.toJSON());

async function toggleShift(userId) {
  const now = Date.now();
  if (shifts.has(userId)) {
    const start = shifts.get(userId);
    shifts.delete(userId);
    const worked = Math.max(1, Math.round((now - start) / 60000));
    const total = (minutes.get(userId) || 0) + worked;
    minutes.set(userId, total);
    return `Ukončil si smenu (+${worked} min, spolu ${total} min).`;
  }
  shifts.set(userId, now);
  return 'Začal si smenu.';
}

async function registerCommands() {
  if (!TOKEN || !CLIENT_ID) {
    console.error('Chýba DISCORD_TOKEN alebo CLIENT_ID v Environment.');
    return;
  }

  const rest = new REST({ version: '10' }).setToken(TOKEN);

  try {
    if (GUILD_ID) {
      await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
        body: commands,
      });
      console.log(`Slash príkazy zaregistrované pre server ${GUILD_ID}.`);
    } else {
      await rest.put(Routes.applicationCommands(CLIENT_ID), {
        body: commands,
      });
      console.log('Globálne slash príkazy zaregistrované.');
    }
  } catch (err) {
    console.error('Chyba pri registrácii príkazov:', err);
  }
}

client.once('ready', async () => {
  console.log(`Prihlásený ako ${client.user.tag}`);
  await registerCommands();
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton()) {
    if (interaction.customId === 'shift_toggle') {
      const msg = await toggleShift(interaction.user.id);
      return interaction.reply({ content: msg, ephemeral: true });
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const { commandName } = interaction;

  if (commandName === 'sluzba') {
    const embed = new EmbedBuilder()
      .setTitle('Panel služby')
      .setDescription('Použi tlačidlo nižšie na začatie alebo ukončenie smeny.');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('shift_toggle')
        .setLabel('Služba ON / OFF')
        .setStyle(ButtonStyle.Primary)
    );

    return interaction.reply({ embeds: [embed], components: [row] });
  }

  if (commandName === 'shift') {
    const msg = await toggleShift(interaction.user.id);
    return interaction.reply({ content: msg, ephemeral: true });
  }

  if (commandName === 'leaderboard') {
    const entries = [...minutes.entries()].sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      return interaction.reply('Zatiaľ nie sú zaznamenané žiadne smeny.');
    }

    const lines = entries
      .slice(0, 10)
      .map(([userId, mins], i) => `${i + 1}. <@${userId}> — ${mins} min`);

    return interaction.reply(lines.join('\n'));
  }

  const targetUser = interaction.options.getUser('user', true);
  const reason =
    interaction.options.getString('reason') || 'Bez udania dôvodu';
  const member = await interaction.guild?.members
    .fetch(targetUser.id)
    .catch(() => null);

  if (commandName === 'kick') {
    if (!member) {
      return interaction.reply({
        content: 'Člen sa nenašiel.',
        ephemeral: true,
      });
    }
    await member.kick(reason);
    return interaction.reply(`Vyhodený: ${targetUser.tag} (${reason})`);
  }

  if (commandName === 'ban') {
    await interaction.guild.members.ban(targetUser.id, { reason });
    return interaction.reply(`Zabanovaný: ${targetUser.tag} (${reason})`);
  }

  if (commandName === 'timeout') {
    if (!member) {
      return interaction.reply({
        content: 'Člen sa nenašiel.',
        ephemeral: true,
      });
    }
    const mins = interaction.options.getInteger('minutes', true);
    await member.timeout(mins * 60 * 1000, reason);
    return interaction.reply(
      `Timeout pre ${targetUser.tag} na ${mins} min (${reason})`
    );
  }
});

client.login(TOKEN);
