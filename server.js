require("dotenv").config();

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const crypto = require("crypto");
const sharp = require("sharp");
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
function generateRobloxPKCE() {
  const verifier = crypto.randomBytes(32).toString("base64url");

  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");

  return { verifier, challenge };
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


async function generateCivilianId(data) {
  const response = await fetch(data.photoUrl);

  if (!response.ok) {
    throw new Error("Nie udało się pobrać awatara.");
  }

  const avatar = Buffer.from(await response.arrayBuffer());

  const escapeXml = value =>
    String(value ?? "").replace(/[<>&'"]/g, c => ({
      "<": "&lt;", ">": "&gt;", "&": "&amp;",
      "'": "&apos;", '"': "&quot;"
    })[c]);

  const firstName = escapeXml(data.firstName);
  const lastName = escapeXml(data.lastName);
  const fullName = `${firstName} ${lastName}`;

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg"
       width="1400" height="900" viewBox="0 0 1400 900">

    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#101c31"/>
        <stop offset="1" stop-color="#294d70"/>
      </linearGradient>

      <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff"/>
        <stop offset="1" stop-color="#e6edf5"/>
      </linearGradient>

      <pattern id="pattern" width="35" height="35"
               patternUnits="userSpaceOnUse">
        <path d="M0 35 L35 0" stroke="#9bb5ce"
              stroke-width="1" opacity=".16"/>
      </pattern>

      <clipPath id="portrait">
        <rect x="45" y="155" width="390" height="680" rx="18"/>
      </clipPath>
    </defs>

    <rect width="1400" height="900" rx="35" fill="url(#background)"/>
    <rect width="1400" height="900" rx="35" fill="url(#pattern)"/>

    <rect x="25" y="25" width="1350" height="850"
          rx="28" fill="url(#panel)"/>

    <!-- Zdjęcie gracza -->
    <rect x="45" y="155" width="390" height="680"
          rx="18" fill="#243d59"/>

    <image href="data:image/png;base64,${avatar.toString("base64")}"
           x="45" y="155" width="390" height="680"
           preserveAspectRatio="xMidYMin slice"
           clip-path="url(#portrait)"/>

    <rect x="45" y="155" width="390" height="680"
          rx="18" fill="none" stroke="#9bb5ce" stroke-width="3"/>

    <!-- Logo NOCTA -->
    <text x="485" y="105" font-family="Arial"
          font-size="66" font-weight="bold" fill="#173454">N</text>

    <text x="565" y="105" font-family="Arial"
          font-size="49" letter-spacing="5"
          font-weight="bold" fill="#173454">NOCTA</text>

    <text x="930" y="82" font-family="Arial"
          font-size="22" font-weight="bold"
          fill="#173454">KARTA POSTACI RP</text>

    <text x="930" y="112" font-family="Arial"
          font-size="17" fill="#647b93">ROLEPLAY CHARACTER CARD</text>

    <!-- Flaga Polski -->
    <rect x="1280" y="45" width="65" height="38" fill="#fff"/>
    <rect x="1280" y="64" width="65" height="19" fill="#dc3545"/>
    <rect x="1280" y="45" width="65" height="38"
          fill="none" stroke="#aab7c5"/>

    <!-- Tytuł -->
    <text x="485" y="160" font-family="Arial"
          font-size="25" font-weight="bold"
          fill="#173454">DOWÓD OSOBISTY</text>

    <text x="485" y="190" font-family="Arial"
          font-size="19" fill="#647b93">IDENTITY CARD</text>

    <!-- Pałac Kultury: stylizowana ilustracja -->
    <g transform="translate(900 205)" opacity=".22"
       fill="#315574">
      <path d="M0 180 L55 180 L55 120 L75 120 L75 95
               L95 95 L95 65 L115 65 L115 20 L135 65
               L155 65 L155 95 L175 95 L175 120
               L195 120 L195 180 L250 180 L250 220 L0 220Z"/>
      <path d="M115 20 L135 0 L155 20Z"/>
      <path d="M125 0 V-25 H145 V0Z"/>
      <path d="M20 180 V145 H45 V180 M205 180 V145 H230 V180"/>
      <path d="M85 95 V65 H105 V95 M165 95 V65 H185 V95"/>
      <path d="M110 220 V180 H150 V220Z"/>
    </g>

    <!-- Dane -->
    <g font-family="Arial">
      <text x="485" y="285" font-size="17"
            letter-spacing="2" fill="#647b93">NAZWISKO / SURNAME</text>
      <text x="485" y="330" font-size="35"
            font-weight="bold" fill="#173454">${lastName}</text>

      <text x="485" y="390" font-size="17"
            letter-spacing="2" fill="#647b93">IMIĘ / FIRST NAME</text>
      <text x="485" y="435" font-size="35"
            font-weight="bold" fill="#173454">${firstName}</text>

      <text x="485" y="495" font-size="17"
            letter-spacing="2" fill="#647b93">DATA / DATE</text>
      <text x="485" y="535" font-size="29"
            fill="#173454">${escapeXml(data.birthDate)}</text>

      <text x="790" y="495" font-size="17"
            letter-spacing="2" fill="#647b93">PŁEĆ / SEX</text>
      <text x="790" y="535" font-size="29"
            fill="#173454">${escapeXml(data.gender)}</text>

      <text x="485" y="600" font-size="17"
            letter-spacing="2" fill="#647b93">NUMER DOWODU / ID NUMBER</text>
      <text x="485" y="640" font-size="29"
            fill="#173454">${escapeXml(data.rpNumber)}</text>

      <text x="485" y="705" font-size="17"
            letter-spacing="2" fill="#647b93">OBYWATELSTWO / NATIONALITY</text>
      <text x="485" y="745" font-size="29"
            fill="#173454">POLSKIE / POLISH</text>
    </g>

    <!-- Podpis -->
    <path d="M920 775 H1325" stroke="#8da3ba" stroke-width="2"/>

    <text x="920" y="815" font-family="Georgia"
          font-size="27" font-style="italic"
          fill="#173454">${fullName}</text>

    <text x="920" y="845" font-family="Arial"
          font-size="13" letter-spacing="2"
          fill="#647b93">PODPIS / SIGNATURE</text>

    <!-- Oznaczenie fikcyjnej karty -->
    <text x="45" y="860" font-family="Arial"
          font-size="13" letter-spacing="2"
          fill="#dbe8f5">NOCTA RP • DOKUMENT FIKCYJNY</text>

  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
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

const robloxId = String(profile.sub);
const robloxUsername = String(profile.preferred_username);

// Sprawdzenie, czy konto nie ma już wniosku
const existing = db.prepare(`
  SELECT id FROM civilian_ids
  WHERE discord_id = ? OR roblox_id = ?
`).get(application.discordId, robloxId);

if (existing) {
  return res.status(409).send(
    "To konto Discord lub Roblox ma już zarejestrowany wniosek."
  );
}

// Pobranie awatara
const photoUrl = await getRobloxAvatar(robloxId);

// Generowanie fikcyjnego numeru dokumentu RP
let rpNumber;

do {
  rpNumber = `RP-${crypto.randomInt(10000000, 100000000)}`;
} while (
  db.prepare("SELECT id FROM civilian_ids WHERE pesel = ?")
    .get(rpNumber)
);

// Zapis wniosku
db.prepare(`
  INSERT INTO civilian_ids (
    discord_id,
    roblox_username,
    roblox_id,
    first_name,
    last_name,
    gender,
    birth_date,
    pesel,
    photo_url,
    status
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Zatwierdzony')
`).run(
  application.discordId,
  robloxUsername,
  robloxId,
  application.firstName,
  application.lastName,
  application.gender,
  application.birthDate,
  rpNumber,
  photoUrl
);

const discordUser = await bot.users.fetch(application.discordId);

const channel = await bot.channels.fetch(
  process.env.DISCORD_CIVILIAN_CHANNEL_ID
);

const imageBuffer = await generateCivilianId({
  photoUrl,
  firstName: application.firstName,
  lastName: application.lastName,
  birthDate: application.birthDate,
  gender: application.gender,
  robloxUsername,
  rpNumber
});

const attachment = new AttachmentBuilder(imageBuffer, {
  name: `NOCTA-${rpNumber}.png`
});

const message =
  `🇵🇱 **NOCTA CLASSIC — DOKUMENT RP**\n` +
  `Imię i nazwisko: ${application.firstName} ${application.lastName}\n` +
  `Roblox: ${robloxUsername}\n` +
  `Numer RP: ${rpNumber}\n` +
  `Obywatelstwo RP: Polskie\n` +
  `Status: Zatwierdzony`;

await discordUser.send({
  content: `Twój dokument NOCTA Classic jest gotowy!\n\n${message}`,
  files: [attachment]
});

if (channel && channel.isTextBased()) {
  await channel.send({
    content: message,
    files: [
      new AttachmentBuilder(imageBuffer, {
        name: `NOCTA-${rpNumber}.png`
      })
    ]
  });
}

return res.send(
  "Konto Roblox potwierdzone. Twój dokument NOCTA Classic został wygenerowany i wysłany."
);
  } catch (error) {
    console.error("Roblox callback error:", error.message);
    return res.status(500).send("Wystąpił błąd podczas logowania Roblox.");
  }
});

app.get("*splat", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = Number(process.env.PORT || 3000);



bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;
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


 
modal.addComponents(
  new ActionRowBuilder().addComponents(firstName),
  new ActionRowBuilder().addComponents(lastName),
  new ActionRowBuilder().addComponents(gender),
  new ActionRowBuilder().addComponents(birthDate),
);
    await interaction.showModal(modal);
  }
});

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
bot.on("interactionCreate", async interaction => {
  if (!interaction.isModalSubmit()) return;
  if (interaction.customId !== "civilian_id_form") return;

  const firstName = interaction.fields.getTextInputValue("first_name").trim();
  const lastName = interaction.fields.getTextInputValue("last_name").trim();
  const gender = interaction.fields.getTextInputValue("gender").trim();
  const birthDate = interaction.fields.getTextInputValue("birth_date").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return interaction.reply({
      content: "Nieprawidłowa data. Użyj formatu RRRR-MM-DD.",
      ephemeral: true
    });
  }

  const ticket = crypto.randomBytes(32).toString("hex");

  pendingRobloxOAuth.set(ticket, {
    discordId: interaction.user.id,
    firstName,
    lastName,
    gender,
    birthDate,
    expiresAt: Date.now() + 5 * 60 * 1000
  });

  const link = `https://nocta-mdt-1.onrender.com/roblox/login?ticket=${ticket}`;

  await interaction.reply({
    content: `Formularz zapisany. Połącz konto Roblox tutaj:\n${link}\nLink wygaśnie za 5 minut.`,
    ephemeral: true
  });
});
bot.login(process.env.DISCORD_BOT_TOKEN);

app.listen(port, () => {
  console.log(`NOCTA MDT: http://localhost:${port}`);
});
