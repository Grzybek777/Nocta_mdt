require("dotenv").config();

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const crypto = require("crypto");
const db = require("./database");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
    ActionRowBuilder,
  AttachmentBuilder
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
const pendingRobloxOAuth = new Map();
const commands = [
  new SlashCommandBuilder()
    .setName("dowod")
    .setDescription("System dowodów cywilnych")
    .addSubcommand(subcommand =>
      subcommand
        .setName("wyrob")
        .setDescription("Złóż wniosek o dowód cywilny")
    )
    .addSubcommand(subcommand =>
      subcommand
        .setName("usun")
        .setDescription("Usuń dowód cywilny")
        .addStringOption(option =>
          option
          .setName("numer")
.setDescription("Numer identyfikacyjny RP dowodu do usunięcia")
            .setRequired(true)
        )
    )
];
function generateRobloxPKCE() {
  const verifier = crypto.randomBytes(32).toString("base64url");

  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");

  return { verifier, challenge };
}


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
app.get("/roblox/login", (req, res) => {
  const ticket = String(req.query.ticket || "");

  if (!/^[a-f0-9]{64}$/.test(ticket)) {
    return res.status(400).send("Nieprawidłowy link.");
  }

  const application = pendingRobloxOAuth.get(ticket);

  if (!application || application.expiresAt < Date.now()) {
    return res.status(400).send("Link wygasł lub został już wykorzystany.");
  }

  res.setHeader("Cache-Control", "no-store");

  res.send(`
    <!doctype html>
    <html lang="pl">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>NOCTA MDT</title>
    </head>
    <body>
      <h1>NOCTA MDT</h1>
      <p>Aby kontynuować, połącz swoje konto Roblox.</p>
      <form method="POST" action="/roblox/start?ticket=${ticket}">
        <button type="submit">Połącz konto Roblox</button>
      </form>
    </body>
    </html>
  `);
});

app.post("/roblox/start", (req, res) => {
  const ticket = String(req.query.ticket || "");

  if (!/^[a-f0-9]{64}$/.test(ticket)) {
    return res.status(400).send("Nieprawidłowy link.");
  }

  const application = pendingRobloxOAuth.get(ticket);

  if (!application || application.expiresAt < Date.now()) {
    return res.status(400).send("Link wygasł lub został już wykorzystany.");
  }

  pendingRobloxOAuth.delete(ticket);

  const { verifier, challenge } = generateRobloxPKCE();
  const state = crypto.randomBytes(32).toString("hex");

  pendingRobloxOAuth.set(state, {
    ...application,
    verifier,
    state,
    expiresAt: Date.now() + 5 * 60 * 1000
  });

  const params = new URLSearchParams({
    client_id: process.env.ROBLOX_CLIENT_ID,
    redirect_uri: process.env.ROBLOX_REDIRECT_URI,
    response_type: "code",
    scope: "openid profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256"
  });

  res.redirect(`${ROBLOX_AUTH_URL}?${params.toString()}`);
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

app.get("/roblox/callback", async (req, res) => {
  try {
    const state = String(req.query.state || "");
    const code = String(req.query.code || "");
    const oauthError = String(req.query.error || "");

    if (!/^[a-f0-9]{64}$/.test(state)) {
      return res.status(400).send("Nieprawidłowa sesja OAuth.");
    }

    const application = pendingRobloxOAuth.get(state);

    if (!application || application.expiresAt < Date.now()) {
      pendingRobloxOAuth.delete(state);
      return res.status(400).send("Sesja wygasła. Rozpocznij ponownie.");
    }

    pendingRobloxOAuth.delete(state);

    if (oauthError || !code) {
      return res.status(400).send("Autoryzacja Roblox została anulowana.");
    }

    const tokenParams = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: application.verifier,
      client_id: process.env.ROBLOX_CLIENT_ID,
      client_secret: process.env.ROBLOX_CLIENT_SECRET
    });

    const tokenResponse = await fetch(ROBLOX_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: tokenParams
    });

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Roblox token error:", tokenData.error || "Unknown error");
      return res.status(400).send("Nie udało się potwierdzić konta Roblox.");
    }

    const profileResponse = await fetch(ROBLOX_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`
      }
    });

    const profile = await profileResponse.json();

    if (
      !profileResponse.ok ||
      !/^\d+$/.test(String(profile.sub || "")) ||
      !profile.preferred_username
    ) {
      return res.status(400).send("Nie udało się pobrać profilu Roblox.");
    }

    console.log(
      "Roblox OAuth verified:",
      profile.preferred_username
    );

return res.send(
  "Konto Roblox zostało pomyślnie potwierdzone!"
);

  } catch (error) {
    console.error("Roblox callback error:", error.message);
    return res.status(500).send(
      "Wystąpił błąd podczas logowania Roblox."
    );
  }
});
app.get("*splat", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = Number(process.env.PORT || 3000);



bot.once("ready", async () => {
  try {
    const rest = new REST({ version: "10" }).setToken(
      process.env.DISCORD_BOT_TOKEN
    );

    await rest.put(
      Routes.applicationGuildCommands(
        bot.user.id,
        process.env.DISCORD_GUILD_ID
      ),
      { body: commands.map(command => command.toJSON()) }
    );

    console.log("Zarejestrowano komendę /dowod");
  } catch (error) {
    console.error("Błąd rejestracji komend:", error);
  }
});
bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName !== "dowod") return;

  const subcommand = interaction.options.getSubcommand();

if (subcommand === "wyrob") {
  const modal = new ModalBuilder()
    .setCustomId("civilian_id_form")
    .setTitle("Wniosek o dowód cywilny");

  const firstName = new TextInputBuilder()
    .setCustomId("first_name")
    .setLabel("Imię")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const lastName = new TextInputBuilder()
    .setCustomId("last_name")
    .setLabel("Nazwisko")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const birthDate = new TextInputBuilder()
    .setCustomId("birth_date")
    .setLabel("Data urodzenia (DD.MM.RRRR)")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const gender = new TextInputBuilder()
    .setCustomId("gender")
    .setLabel("Płeć")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

const pesel = new TextInputBuilder()
    .setCustomId("pesel")
    .setLabel("Numer identyfikacyjny RP")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(firstName),
    new ActionRowBuilder().addComponents(lastName),
    new ActionRowBuilder().addComponents(birthDate),
    new ActionRowBuilder().addComponents(gender),
    new ActionRowBuilder().addComponents(pesel)
  );

  return interaction.showModal(modal);
if (subcommand === "usun") {
  const numer = interaction.options.getString("numer");

  return interaction.reply({
    content: `Wybrany numer dowodu: ${numer}. Obsługę usuwania dodamy za chwilę.`,
    ephemeral: true
  });
}
}
});
bot.on("interactionCreate", async interaction => {
  if (!interaction.isModalSubmit()) return;
  if (interaction.customId !== "civilian_id_form") return;

  const firstName = interaction.fields.getTextInputValue("first_name");
  const lastName = interaction.fields.getTextInputValue("last_name");
  const birthDate = interaction.fields.getTextInputValue("birth_date");
  const gender = interaction.fields.getTextInputValue("gender");
  const pesel = interaction.fields.getTextInputValue("pesel");

  return interaction.reply({
    content: "Formularz został odebrany. W kolejnym kroku dodamy zapis i weryfikację Roblox.",
    ephemeral: true
  });
});
bot.login(process.env.DISCORD_BOT_TOKEN);

app.listen(port, () => {
  console.log(`NOCTA MDT: http://localhost:${port}`);
});
