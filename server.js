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
  const contentType = response.headers.get("content-type") || "image/png";
  const mimeType = contentType.split(";")[0].trim();

  const escapeXml = value =>
    String(value ?? "").replace(/[<>&'"]/g, c => ({
      "<": "&lt;", ">": "&gt;", "&": "&amp;",
      "'": "&apos;", '"': "&quot;"
    })[c]);

  const normalizeGender = value => {
    const g = String(value ?? "").trim().toUpperCase();
    if (["M", "K", "F"].includes(g)) return g === "F" ? "K" : g;
    if (g.startsWith("M") || g.includes("MALE") || g.includes("MĘŻ")) return "M";
    if (g.startsWith("K") || g.includes("FEM") || g.includes("KOB")) return "K";
    return escapeXml(value ?? "");
  };

  const firstName = escapeXml(data.firstName);
  const lastName = escapeXml(data.lastName);
  const fullName = `${firstName} ${lastName}`.trim();
  const birthDate = escapeXml(data.birthDate);
  const gender = escapeXml(normalizeGender(data.gender));
  const rpNumber = escapeXml(data.rpNumber);

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg"
       width="1400" height="900" viewBox="0 0 1400 900">

    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff8fc"/>
        <stop offset="50%" stop-color="#f4dce9"/>
        <stop offset="100%" stop-color="#e8c5d8"/>
      </linearGradient>

      <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fffefe"/>
        <stop offset="55%" stop-color="#fff6fa"/>
        <stop offset="100%" stop-color="#f4e3ed"/>
      </linearGradient>

      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#d69ab9"/>
        <stop offset="50%" stop-color="#f0c9dc"/>
        <stop offset="100%" stop-color="#bd83a5"/>
      </linearGradient>

      <!-- Wzór inspirowany polskim dowodem osobistym (gilosz + rozety) -->
      <pattern id="polishIdPattern" width="120" height="60"
               patternUnits="userSpaceOnUse">
        <path d="M0 15 Q30 3 60 15 T120 15"
              fill="none" stroke="#c98aa9" stroke-width="1.1" opacity="0.34"/>
        <path d="M0 30 Q30 42 60 30 T120 30"
              fill="none" stroke="#b97799" stroke-width="1" opacity="0.28"/>
        <path d="M0 45 Q30 33 60 45 T120 45"
              fill="none" stroke="#c98aa9" stroke-width="1.1" opacity="0.32"/>
        <circle cx="60" cy="30" r="14"
                fill="none" stroke="#c585a6" stroke-width="0.9" opacity="0.25"/>
        <circle cx="60" cy="30" r="6"
                fill="none" stroke="#b97799" stroke-width="0.8" opacity="0.25"/>
      </pattern>

      <clipPath id="portrait">
        <rect x="48" y="65" width="385" height="755" rx="18"/>
      </clipPath>
    </defs>

    <!-- Tło karty -->
    <rect width="1400" height="900" rx="35" fill="url(#background)"/>

    <!-- Wewnętrzny panel z wzorem dowodowym -->
    <rect x="25" y="25" width="1350" height="850" rx="28" fill="url(#panel)"/>
    <rect x="25" y="25" width="1350" height="850" rx="28"
          fill="url(#polishIdPattern)" opacity="0.75"/>

    <!-- Ramki ochronne -->
    <rect x="25" y="25" width="1350" height="850" rx="28"
          fill="none" stroke="#d6a5bd" stroke-width="3"/>
    <rect x="38" y="38" width="1324" height="824" rx="23"
          fill="none" stroke="#edc9da" stroke-width="2"/>

    <!-- LEWA STRONA: Zdjęcie gracza -->
    <rect x="48" y="65" width="385" height="755" rx="18" fill="#e7c8d9"/>
    <image href="data:${mimeType};base64,${avatar.toString("base64")}"
           x="48" y="65" width="385" height="755"
           preserveAspectRatio="xMidYMin slice"
           clip-path="url(#portrait)"/>
    <rect x="48" y="65" width="385" height="755" rx="18"
          fill="none" stroke="#c58eaa" stroke-width="4"/>

    <!-- GÓRA: N + NOCTA + (odstęp) + DOWÓD OSOBISTY + Flaga Polski -->
    <text x="475" y="122" font-family="Georgia, serif"
          font-size="78" font-weight="bold" fill="#713e5b">N</text>

    <text x="548" y="114" font-family="Georgia, serif"
          font-size="48" letter-spacing="4" font-weight="bold"
          fill="#713e5b">NOCTA</text>

    <!-- Oddalony napis DOWÓD OSOBISTY (PL / EN) -->
    <text x="845" y="92" font-family="Georgia, serif"
          font-size="27" letter-spacing="1.5" font-weight="bold"
          fill="#713e5b">DOWÓD OSOBISTY</text>
    <text x="845" y="122" font-family="Arial, sans-serif"
          font-size="17" letter-spacing="2.5"
          fill="#9d6884">IDENTITY CARD</text>

    <!-- Flaga Polski w prawym górnym rogu -->
    <g transform="translate(1265, 58)">
      <rect width="74" height="44" rx="3" fill="#ffffff" stroke="#c58eaa" stroke-width="2"/>
      <rect y="22" width="74" height="22" rx="0" fill="#dc3545"/>
      <rect width="74" height="44" rx="3" fill="none" stroke="#c58eaa" stroke-width="2"/>
    </g>

    <!-- Linia pod nagłówkiem -->
    <path d="M475 148 H1340" stroke="url(#accent)" stroke-width="3"/>

    <!-- PRAWA STRONA: Pałac Kultury i Nauki (prawie połowa szerokości) -->
    <g transform="translate(835, 195)" fill="#9c6683" opacity="0.34">
      <!-- Podstawa -->
      <rect x="0" y="340" width="495" height="48" rx="4"/>
      <rect x="55" y="295" width="385" height="45"/>
      <!-- Skrzydła boczne -->
      <rect x="18" y="310" width="55" height="30"/>
      <rect x="422" y="310" width="55" height="30"/>
      <!-- Korpus środkowy -->
      <rect x="115" y="235" width="265" height="60"/>
      <rect x="155" y="175" width="185" height="60"/>
      <rect x="190" y="122" width="115" height="53"/>
      <rect x="216" y="76" width="63" height="46"/>
      <!-- Iglica -->
      <polygon points="247.5,8 228,76 267,76"/>
      <rect x="245" y="-22" width="5" height="34"/>
      <!-- Zegar / okna -->
      <circle cx="247.5" cy="148" r="16" fill="#fff8fc" opacity="0.65"/>
      <g fill="#fff8fc" opacity="0.55">
        <rect x="135" y="250" width="14" height="28"/>
        <rect x="165" y="250" width="14" height="28"/>
        <rect x="195" y="250" width="14" height="28"/>
        <rect x="286" y="250" width="14" height="28"/>
        <rect x="316" y="250" width="14" height="28"/>
        <rect x="346" y="250" width="14" height="28"/>
      </g>
    </g>

    <!-- PODPIS pod Pałacem Kultury -->
    <line x1="875" y1="670" x2="1315" y2="670"
          stroke="#c58eaa" stroke-width="2.5"/>
    <text x="1095" y="722" text-anchor="middle"
          font-family="Georgia, serif" font-size="38"
          font-style="italic" fill="#713e5b">${fullName}</text>
    <text x="1095" y="756" text-anchor="middle"
          font-family="Arial, sans-serif" font-size="14"
          letter-spacing="3" fill="#9d6884">PODPIS / SIGNATURE</text>

    <!-- KOLUMNA DANYCH pod NOCTA -->
    <g font-family="Arial, sans-serif">
      <!-- 1. NAZWISKO -->
      <text x="475" y="198" font-size="15" letter-spacing="2.5" fill="#9d6884">
        NAZWISKO / SURNAME
      </text>
      <text x="475" y="236" font-size="34" font-weight="bold" fill="#713e5b">
        ${lastName}
      </text>
      <line x1="475" y1="252" x2="800" y2="252" stroke="#e2bdd0" stroke-width="1.5"/>

      <!-- 2. IMIĘ -->
      <text x="475" y="294" font-size="15" letter-spacing="2.5" fill="#9d6884">
        IMIĘ / GIVEN NAME
      </text>
      <text x="475" y="332" font-size="34" font-weight="bold" fill="#713e5b">
        ${firstName}
      </text>
      <line x1="475" y1="348" x2="800" y2="348" stroke="#e2bdd0" stroke-width="1.5"/>

      <!-- 3. DATA -->
      <text x="475" y="390" font-size="15" letter-spacing="2.5" fill="#9d6884">
        DATA / DATE OF BIRTH
      </text>
      <text x="475" y="428" font-size="30" font-weight="bold" fill="#713e5b">
        ${birthDate}
      </text>
      <line x1="475" y1="444" x2="800" y2="444" stroke="#e2bdd0" stroke-width="1.5"/>

      <!-- 4. PŁEĆ (M / K) -->
      <text x="475" y="486" font-size="15" letter-spacing="2.5" fill="#9d6884">
        PŁEĆ / SEX
      </text>
      <text x="475" y="524" font-size="30" font-weight="bold" fill="#713e5b">
        ${gender}
      </text>
      <line x1="475" y1="540" x2="800" y2="540" stroke="#e2bdd0" stroke-width="1.5"/>

      <!-- 5. NUMER DOWODU -->
      <text x="475" y="582" font-size="15" letter-spacing="2.5" fill="#9d6884">
        NUMER DOWODU / ID NUMBER
      </text>
      <text x="475" y="620" font-size="30" font-weight="bold" fill="#713e5b">
        ${rpNumber}
      </text>
      <line x1="475" y1="636" x2="800" y2="636" stroke="#e2bdd0" stroke-width="1.5"/>

      <!-- 6. OBYWATELSTWO -->
      <text x="475" y="678" font-size="15" letter-spacing="2.5" fill="#9d6884">
        OBYWATELSTWO / NATIONALITY
      </text>
      <text x="475" y="716" font-size="30" font-weight="bold" fill="#713e5b">
        POLSKIE / POLISH
      </text>
    </g>

    <!-- Stopka RP -->
    <text x="48" y="852" font-family="Arial, sans-serif"
          font-size="13" letter-spacing="2.5" fill="#9d6884">
      NOCTA RP • DOKUMENT FIKCYJNY
    </text>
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
