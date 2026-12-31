require("dotenv").config();

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder
} = require("discord.js");


const required = ["DISCORD_BOT_TOKEN", "DISCORD_GUILD_ID", "SESSION_SECRET"];
for (const key of required) {
  if (!process.env[key] || process.env[key].startsWith("WKLEJ_")) {
    console.error(`Brakuje poprawnej wartości ${key} w pliku .env`);
    process.exit(1);
  }
}

const app = express();
const ROBLOX_AUTH_URL = "https://apis.roblox.com/oauth/v1/authorize";
const ROBLOX_TOKEN_URL = "https://apis.roblox.com/oauth/v1/token";
const ROBLOX_USERINFO_URL = "https://apis.roblox.com/oauth/v1/userinfo";
const bot = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers
  ]
});
const pendingCodes = new Map();
const pendingRobloxVerifications = new Map();
const pendingRobloxOAuth = new Map();
function generateRobloxPKCE() {
  const verifier = crypto.randomBytes(32).toString("base64url");

  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");

  return { verifier, challenge };
}

function generateRobloxVerificationCode() {
  return "NOCTA-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

async function findRobloxUser(username) {
  const response = await fetch(
    "https://users.roblox.com/v1/usernames/users",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        usernames: [username],
        excludeBannedUsers: true
      })
    }
  );

  if (!response.ok) {
    throw new Error("Nie udało się połączyć z Roblox API.");
  }

  const data = await response.json();

  if (!data.data || data.data.length === 0) {
    return null;
  }

  return data.data[0];
}
async function getRobloxProfile(userId) {
  const response = await fetch(
    `https://users.roblox.com/v1/users/${userId}`
  );

  if (!response.ok) {
    throw new Error("Nie udało się pobrać profilu Roblox.");
  }

  const profile = await response.json();

  console.log("Dane profilu Roblox:", JSON.stringify(profile, null, 2));

  return profile;
}
async function getRobloxAvatar(userId) {
  const response = await fetch(
    `https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=420x420&format=Png&isCircular=false`
  );

  if (!response.ok) {
    throw new Error("Nie udało się pobrać awatara Roblox.");
  }

  const data = await response.json();

  if (!data.data || !data.data[0] || data.data[0].state !== "Completed") {
    throw new Error("Awatar Roblox nie jest jeszcze dostępny.");
  }

  return data.data[0].imageUrl;
}

async function verifyRobloxOwnership(userId, code) {
  const profile = await getRobloxProfile(userId);

  console.log("Pełne dane profilu Roblox:", JSON.stringify(profile, null, 2));

  if (typeof profile.description !== "string") {
    return false;
  }

  return profile.description.trim().includes(code.trim());
}

const commands = [
  new SlashCommandBuilder()
    .setName("dowod")
    .setDescription("System dowodów cywilnych")
    .addSubcommand(subcommand =>
      subcommand
        .setName("wyrob")
        .setDescription("Złóż wniosek o dowód cywilny RP")
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName("weryfikuj")
        .setDescription("Zweryfikuj swoje konto Roblox")
    )
].map(command => command.toJSON());

const DEFAULT_ROLE = "Funkcjonariusz";
const ROLES = [
  "Administrator",
  "Dowódca",
  "Funkcjonariusz"
];


  
function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: "Musisz się zalogować." });
  }

  const user = db.prepare(
    "SELECT * FROM users WHERE id = ?"
  ).get(req.session.user.id);

  if (!user || user.blocked) {
    return res.status(403).json({ error: "Brak dostępu do MDT." });
  }

  req.currentUser = user;
  next();
}

function requireAdmin(req, res, next) {
  requireLogin(req, res, () => {
    if (req.currentUser.role !== "Administrator") {
      return res.status(403).json({
        error: "Wymagane uprawnienia administratora."
      });
    }

    next();
  });
}

function saveUser(user) {
  db.prepare(`
    INSERT INTO users (id, username, display_name, role)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      username = excluded.username,
      display_name = excluded.display_name
  `).run(
    user.id,
    user.username,
    user.displayName,
    DEFAULT_ROLE
  );
}
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json());
app.use(session({
  name: "nocta.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/me", (req, res) => {
  if (!req.session.user) {
    return res.json({ user: null });
  }

  const user = db.prepare(`
    SELECT id, username, display_name, role
    FROM users
    WHERE id = ?
  `).get(req.session.user.id);

  if (!user) {
    return res.json({ user: null });
  }

  res.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role
    }
  });
});
const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Za dużo prób. Odczekaj 10 minut." }
});

function validDiscordId(id) {
  return typeof id === "string" && /^\d{17,20}$/.test(id);
}



app.post("/api/login/request", loginLimiter, async (req, res) => {
  try {
    const discordId = String(req.body.discordId || "").trim();
    if (!validDiscordId(discordId)) {
      return res.status(400).json({ error: "Wpisz poprawny Discord User ID (17–20 cyfr)." });
    }

    const guild = await bot.guilds.fetch(process.env.DISCORD_GUILD_ID);
    const member = await guild.members.fetch(discordId).catch(() => null);
    if (!member) {
      return res.status(403).json({ error: "Nie znaleziono Cię na serwerze Discord NOCTA." });
    }

    const user = await bot.users.fetch(discordId);
    const code = crypto.randomInt(100000, 1000000).toString();
    const key = `${req.ip}:${discordId}`;
       req.session.pendingDiscordId = discordId;

    pendingCodes.set(key, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    });

    await user.send(
      `Twój jednorazowy kod logowania do NOCTA MDT: ${code}\nKod jest ważny 5 minut. Jeśli to nie Ty próbujesz się zalogować, zignoruj tę wiadomość.`
    );

    res.json({
      message: "Kod wysłano na Discord DM."
    });
  } catch (error) {
    console.error("Login request error:", error.message);
    res.status(500).json({
      error: "Nie udało się wysłać kodu. Sprawdź ustawienia bota i możliwość otrzymywania DM."
    });
  }
});

app.post("/api/login/verify", loginLimiter, async (req, res) => {
  const discordId = req.session.pendingDiscordId;
  const code = String(req.body.code || "").trim();

  if (!discordId || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Najpierw poproś o kod." });
  }

  const key = `${req.ip}:${discordId}`;
  const record = pendingCodes.get(key);

  if (!record || record.expiresAt < Date.now()) {
    pendingCodes.delete(key);
    return res.status(400).json({ error: "Kod wygasł." });
  }

  record.attempts += 1;

  if (record.attempts > 5) {
    pendingCodes.delete(key);
    return res.status(429).json({ error: "Za dużo prób." });
  }

  if (record.code !== code) {
    return res.status(400).json({ error: "Nieprawidłowy kod." });
  }

  pendingCodes.delete(key);

  const discordUser = await bot.users.fetch(discordId);

  req.session.user = {
    id: discordId,
    username: discordUser.username,
    displayName: discordUser.globalName || discordUser.username
  };

  saveUser(req.session.user);
  delete req.session.pendingDiscordId;

  res.json({ user: req.session.user });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// ===== PANEL ADMINISTRATORA =====
// ===== DOWODY CYWILNE =====

app.get("/api/civilian-ids", requireAdmin, (req, res) => {
  const applications = db.prepare(`
    SELECT *
    FROM civilian_ids
    ORDER BY created_at DESC
  `).all();

  res.json({ applications });
});
// ZATWIERDZANIE DOWODU

app.post("/api/civilian-ids/:id/approve", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Nieprawidłowe ID." });
  }

  const result = db.prepare(`
    UPDATE civilian_ids
    SET status = 'Zatwierdzony',
        approved_at = CURRENT_TIMESTAMP,
        approved_by = ?
    WHERE id = ? AND status = 'Oczekuje'
  `).run(req.currentUser.id, id);

  if (!result.changes) {
    return res.status(404).json({
      error: "Nie znaleziono oczekującego wniosku."
    });
  }

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(req.currentUser.id, "Zatwierdzenie dowodu cywilnego", `Wniosek ID ${id}`);

  res.json({ success: true });
});

// ODRZUCANIE WNIOSKU

app.post("/api/civilian-ids/:id/reject", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Nieprawidłowe ID." });
  }

  const result = db.prepare(`
    UPDATE civilian_ids
    SET status = 'Odrzucony'
    WHERE id = ? AND status = 'Oczekuje'
  `).run(id);

  if (!result.changes) {
    return res.status(404).json({
      error: "Nie znaleziono oczekującego wniosku."
    });
  }

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(req.currentUser.id, "Odrzucenie dowodu cywilnego", `Wniosek ID ${id}`);

  res.json({ success: true });
});
app.get("/api/admin/users", requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, display_name, role, blocked, created_at
    FROM users ORDER BY created_at DESC
  `).all();

  res.json({ users });
});

app.post("/api/admin/users/:id/role", requireAdmin, (req, res) => {
  const userId = req.params.id;
  const role = req.body.role;

  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: "Nieprawidłowa rola." });
  }

  const target = db.prepare(
    "SELECT id, role FROM users WHERE id = ?"
  ).get(userId);

  if (!target) {
    return res.status(404).json({ error: "Nie znaleziono użytkownika." });
  }

  if (target.role === "Administrator" && role !== "Administrator") {
    const count = db.prepare(
      "SELECT COUNT(*) AS total FROM users WHERE role = 'Administrator'"
    ).get().total;

    if (count <= 1) {
      return res.status(400).json({
        error: "Nie można odebrać roli ostatniemu administratorowi."
      });
    }
  }

  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, userId);

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(req.currentUser.id, "Zmiana roli", `${userId}: ${target.role} -> ${role}`);

  res.json({ success: true });
});
// Usuwanie dowodu cywilnego
app.delete("/api/civilian-ids/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      error: "Nieprawidłowe ID dowodu."
    });
  }

  const document = db.prepare(
    "SELECT id, first_name, last_name FROM civilian_ids WHERE id = ?"
  ).get(id);

  if (!document) {
    return res.status(404).json({
      error: "Nie znaleziono dowodu."
    });
  }

  db.prepare(
    "DELETE FROM civilian_ids WHERE id = ?"
  ).run(id);

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(
    req.currentUser.id,
    "Usunięcie dowodu cywilnego",
    `Dowód ID ${id}: ${document.first_name} ${document.last_name}`
  );

  res.json({ success: true });
});
app.post("/api/admin/users/:id/block", requireAdmin, (req, res) => {
  const userId = req.params.id;
  const blocked = req.body.blocked === true ? 1 : 0;

  if (userId === req.currentUser.id && blocked) {
    return res.status(400).json({ error: "Nie możesz zablokować własnego konta." });
  }

  const target = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);

  if (!target) {
    return res.status(404).json({ error: "Nie znaleziono użytkownika." });
  }

  db.prepare("UPDATE users SET blocked = ? WHERE id = ?").run(blocked, userId);

  res.json({ success: true });
});

// ===== BAZA OSÓB =====

// Pobieranie i wyszukiwanie kartotek
app.get("/api/persons", requireLogin, (req, res) => {
  const search = String(req.query.search || "").trim();

  const persons = db.prepare(`
    SELECT *
    FROM persons
    WHERE name LIKE ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(`%${search}%`);

  res.json({ persons });
});

// Dodawanie nowej osoby
app.post("/api/persons", requireLogin, (req, res) => {
  const name = String(req.body.name || "").trim();
  const birthDate = String(req.body.birth_date || "").trim();
  const description = String(req.body.description || "").trim();
  const notes = String(req.body.notes || "").trim();

  if (!name || name.length > 100) {
    return res.status(400).json({
      error: "Podaj poprawne imię i nazwisko postaci."
    });
  }

  const result = db.prepare(`
    INSERT INTO persons (name, birth_date, description, notes)
    VALUES (?, ?, ?, ?)
  `).run(name, birthDate, description, notes);

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(
    req.currentUser.id,
    "Dodanie osoby",
    `Utworzono kartotekę ID ${result.lastInsertRowid}`
  );

  res.json({
    success: true,
    id: result.lastInsertRowid
  });
});

// Edycja kartoteki
app.put("/api/persons/:id", requireLogin, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body.name || "").trim();

  if (!Number.isInteger(id) || id <= 0 || !name || name.length > 100) {
    return res.status(400).json({
      error: "Nieprawidłowe dane."
    });
  }

  const result = db.prepare(`
    UPDATE persons
    SET name = ?, birth_date = ?, description = ?, notes = ?
    WHERE id = ?
  `).run(
    name,
    String(req.body.birth_date || "").trim(),
    String(req.body.description || "").trim(),
    String(req.body.notes || "").trim(),
    id
  );

  if (!result.changes) {
    return res.status(404).json({
      error: "Nie znaleziono kartoteki."
    });
  }

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(req.currentUser.id, "Edycja osoby", `Kartoteka ID ${id}`);

  res.json({ success: true });
});

// Usuwanie kartoteki tylko dla dowódcy i administratora
app.delete("/api/persons/:id", requireLogin, (req, res) => {
  if (!["Administrator", "Dowódca"].includes(req.currentUser.role)) {
    return res.status(403).json({
      error: "Tylko Dowódca lub Administrator może usuwać kartoteki."
    });
  }

  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Nieprawidłowe ID." });
  }

  const result = db.prepare(
    "DELETE FROM persons WHERE id = ?"
  ).run(id);

  if (!result.changes) {
    return res.status(404).json({
      error: "Nie znaleziono kartoteki."
    });
  }

  db.prepare(`
    INSERT INTO audit_log (user_id, action, details)
    VALUES (?, ?, ?)
  `).run(req.currentUser.id, "Usunięcie osoby", `Kartoteka ID ${id}`);

  res.json({ success: true });
});

// Strona główna
app.get("*splat", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = Number(process.env.PORT || 3000);



bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;
if (
  interaction.commandName === "dowod" &&
  interaction.options.getSubcommand() === "weryfikuj"
) {
  const pending = pendingRobloxVerifications.get(interaction.user.id);

  if (!pending) {
    return interaction.reply({
      content: "Nie masz oczekującej weryfikacji. Najpierw użyj /dowod wyrob.",
      ephemeral: true
    });
  }

  if (Date.now() - pending.createdAt > 10 * 60 * 1000) {
    pendingRobloxVerifications.delete(interaction.user.id);

    return interaction.reply({
      content: "Kod wygasł. Złóż wniosek ponownie.",
      ephemeral: true
    });
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const verified = await verifyRobloxOwnership(
      pending.robloxId,
      pending.verificationCode
    );

    if (!verified) {
      return interaction.editReply(
        "Nie znaleziono kodu w opisie profilu Roblox. Sprawdź opis i spróbuj ponownie."
      );
    }

    const avatarUrl = await getRobloxAvatar(pending.robloxId);
    const fictionalId = crypto.randomBytes(6).toString("hex").toUpperCase();

    const result = db.prepare(`
      INSERT INTO civilian_ids (
        discord_id,
        roblox_username,
        roblox_id,
        first_name,
        last_name,
        gender,
        birth_date,
        pesel,
        photo_url
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      interaction.user.id,
      pending.robloxUsername,
      pending.robloxId,
      pending.firstName,
      pending.lastName,
      pending.gender,
      pending.birthDate,
      fictionalId,
      avatarUrl
    );

    pendingRobloxVerifications.delete(interaction.user.id);

    return interaction.editReply(
      `Konto Roblox zostało zweryfikowane!\nWniosek zapisany w NOCTA MDT. Numer wniosku: ${result.lastInsertRowid}.\nTeraz czeka na decyzję administratora.`
    );
  } catch (error) {
    console.error("Błąd weryfikacji Roblox:", error);

    return interaction.editReply(
      "Wystąpił błąd podczas weryfikacji. Spróbuj ponownie później."
    );
  }
}

  if (
    interaction.commandName === "dowod" &&
    interaction.options.getSubcommand() === "wyrob"
  ) {
    const modal = new ModalBuilder()
      .setCustomId("civilian_id_form")
      .setTitle("Wniosek o dowód cywilny RP");

    const firstName = new TextInputBuilder()
      .setCustomId("first_name")
      .setLabel("Imię postaci")
      .setStyle(TextInputStyle.Short)
      .setMaxLength(30)
      .setRequired(true);

    const lastName = new TextInputBuilder()
      .setCustomId("last_name")
      .setLabel("Nazwisko postaci")
      .setStyle(TextInputStyle.Short)
      .setMaxLength(30)
      .setRequired(true);

    const gender = new TextInputBuilder()
      .setCustomId("gender")
      .setLabel("Płeć postaci (np. Mężczyzna/Kobieta)")
      .setStyle(TextInputStyle.Short)
      .setMaxLength(20)
      .setRequired(true);

    const birthDate = new TextInputBuilder()
      .setCustomId("birth_date")
      .setLabel("Data urodzenia postaci (RRRR-MM-DD)")
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("2000-01-15")
      .setRequired(true);


   const robloxName = new TextInputBuilder()
  .setCustomId("roblox_username")
  .setLabel("Nazwa użytkownika Roblox")
  .setStyle(TextInputStyle.Short)
  .setMaxLength(20)
  .setRequired(true);
 
modal.addComponents(
  new ActionRowBuilder().addComponents(firstName),
  new ActionRowBuilder().addComponents(lastName),
  new ActionRowBuilder().addComponents(gender),
  new ActionRowBuilder().addComponents(birthDate),
  new ActionRowBuilder().addComponents(robloxName)
);
    await interaction.showModal(modal);
  }
});


bot.on("interactionCreate", async interaction => {
  if (!interaction.isModalSubmit()) return;
  if (interaction.customId !== "civilian_id_form") return;

  const firstName = interaction.fields.getTextInputValue("first_name").trim();
  const lastName = interaction.fields.getTextInputValue("last_name").trim();
  const gender = interaction.fields.getTextInputValue("gender").trim();
  const birthDate = interaction.fields.getTextInputValue("birth_date").trim();

const robloxUsername = interaction.fields
  .getTextInputValue("roblox_username")
  .trim();


  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return interaction.reply({
      content: "Nieprawidłowa data. Użyj formatu RRRR-MM-DD.",
      ephemeral: true
    });
  }

const robloxUser = await findRobloxUser(robloxUsername);

if (!robloxUser) {
  return interaction.reply({
    content: "Nie znaleziono takiego konta Roblox. Sprawdź nazwę użytkownika.",
    ephemeral: true
  });
}

const verificationCode = generateRobloxVerificationCode();

pendingRobloxVerifications.set(interaction.user.id, {
  robloxId: String(robloxUser.id),
  robloxUsername: robloxUser.name,
  firstName,
  lastName,
  gender,
  birthDate,
  verificationCode,
  createdAt: Date.now()
});

return interaction.reply({
  content:
    `Znaleziono konto Roblox: ${robloxUser.name}\n\n` +
    `Umieść ten kod w opisie swojego publicznego profilu Roblox:\n` +
    `**${verificationCode}**\n\n` +
    `Następnie użyj komendy /dowod weryfikuj.`,
  ephemeral: true
});
 

  try {
    const result = db.prepare(`
      INSERT INTO civilian_ids (
        discord_id,
        roblox_username,
        roblox_id,
        first_name,
        last_name,
        gender,
        birth_date,
        pesel
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      interaction.user.id,
      robloxUsername,
      robloxId,
      firstName,
      lastName,
      gender,
      birthDate,
      fictionalPesel
    );

    await interaction.reply({
      content: `Wniosek o dowód RP został wysłany do NOCTA MDT. Numer wniosku: ${result.lastInsertRowid}.`,
      ephemeral: true
    });
  } catch (error) {
    console.error("Błąd zapisu wniosku:", error);

    await interaction.reply({
      content: "Nie udało się zapisać wniosku. Spróbuj ponownie później.",
      ephemeral: true
    });
  }
});

bot.login(process.env.DISCORD_BOT_TOKEN);

bot.once("clientReady", async () => {
  console.log(`NoctaBot działa jako ${bot.user.tag}`);

  try {
    const rest = new REST({ version: "10" })
      .setToken(process.env.DISCORD_BOT_TOKEN);

    await rest.put(
      Routes.applicationGuildCommands(
        bot.user.id,
        process.env.DISCORD_GUILD_ID
      ),
      { body: commands }
    );

    console.log("Zarejestrowano komendę /dowod wyrob");
  } catch (error) {
    console.error("Błąd rejestracji komend:", error);
  }
});


app.listen(port, () => {
  console.log(`NOCTA MDT: http://localhost:${port}`);
});
