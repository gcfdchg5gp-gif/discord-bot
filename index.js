const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder
} = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error('Chýba DISCORD_TOKEN, CLIENT_ID alebo GUILD_ID v premenných prostredia.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Jednoduchá pamäť v RAM (po reštarte hostingu sa vynuluje)
const activeShifts = new Map(); // userId -> startTimestamp
const totalMinutes = new Map(); // userId -> minutes

const commands = [
  new SlashCommandBuilder().setName('sluzba').setDescription('Otvorí panel pre službu'),
  new SlashCommandBuilder().setName('shift').setDescription('Začne alebo ukončí smenu'),
  new SlashCommandBuilder().setName('leaderboard').setDescription('Rebríček odslúženého času'),
  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Vyhodí člena zo servera')
    .addUserOption((o) => o.setName('user').setDescription('Používateľ').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),
  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Zabanuje člena zo servera')
    .addUserOption((o) => o.setName('user').setDescription('Používateľ').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Dá členovi timeout v minútach')
    .addUserOption((o) => o.setName('user').setDescription('Používateľ').setRequired(true))
    .addIntegerOption((o) =>
      o.setName('minutes').setDescription('Trvanie v minútach').setRequired(true).setMinValue(1).setMaxValue(40320)
    )
    .addStringOption((o) => o.setName('reason').setDescription('Dôvod'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
].map((cmd) => cmd.toJSON());

function formatDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

async function toggleShift(userId) {
  const now = Date.now();
  if (activeShifts.has(userId)) {
    const start = activeShifts.get(userId);
    activeShifts.delete(userId);
    const worked = Math.max(1, Math.round((now - start) / 60000));
    const updated = (totalMinutes.get(userId) || 0) + worked;
    totalMinutes.set(userId, updated);
    return `Ukončil si službu (+${worked} min). Spolu: **${formatDuration(updated)}**.`;
  }
  activeShifts.set(userId, now);
  return 'Začal si službu. Keď skončíš, použi znova `/shift` alebo tlačidlo.';
}

client.once('ready', async () => {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
  console.log(`Prihlásený ako ${client.user.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton() && interaction.customId === 'toggle_sluzba') {
    const msg = await toggleShift(interaction.user.id);
    return interaction.reply({ content: msg, ephemeral: true });
  }

  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'sluzba') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('toggle_sluzba')
        .setLabel('Začať / Ukončiť službu')
        .setStyle(ButtonStyle.Primary)
    );
    return interaction.reply({ content: 'Ovládanie služby:', components: [row] });
  }

  if (interaction.commandName === 'shift') {
    const msg = await toggleShift(interaction.user.id);
    return interaction.reply({ content: msg, ephemeral: true });
  }

  if (interaction.commandName === 'leaderboard') {
    const sorted = [...totalMinutes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    const description = sorted.length
      ? sorted.map(([id, mins], i) => `${i + 1}. <@${id}> — **${formatDuration(mins)}**`).join('\n')
      : 'Zatiaľ nie sú zapísané žiadne dokončené služby.';

    const embed = new EmbedBuilder()
      .setTitle('Leaderboard služieb')
      .setDescription(description)
      .setColor(0x5865f2);

    return interaction.reply({ embeds: [embed] });
  }

  const targetUser = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('reason') || 'Bez udania dôvodu';
  const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

  if (interaction.commandName === 'kick') {
    if (!member) return interaction.reply({ content: 'Člen sa nenašiel.', ephemeral: true });
    await member.kick(reason);
    return interaction.reply({ content: `Vyhodený: ${targetUser.tag} (${reason})` });
  }

  if (interaction.commandName === 'ban') {
    await interaction.guild.members.ban(targetUser.id, { reason });
    return interaction.reply({ content: `Zabanovaný: ${targetUser.tag} (${reason})` });
  }

  if (interaction.commandName === 'timeout') {
    if (!member) return interaction.reply({ content: 'Člen sa nenašiel.', ephemeral: true });
    const minutes = interaction.options.getInteger('minutes', true);
    await member.timeout(minutes * 60 * 1000, reason);
    return interaction.reply({ content: `Timeout pre ${targetUser.tag} na ${minutes} min (${reason}).` });
  }
});

client.login(TOKEN);
