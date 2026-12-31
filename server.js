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
  const expiryDate = escapeXml(data.expiryDate || "12.05.2035");
  const gender = escapeXml(normalizeGender(data.gender));
  const rpNumber = escapeXml(data.rpNumber);
  const nationality = escapeXml(data.nationality || "NOCTA");

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg"
       width="1400" height="900" viewBox="0 0 1400 900">

    <defs>
      <!-- Jasne, giloszowe tło jak na górnym dowodzie -->
      <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="0.85">
        <stop offset="0%" stop-color="#c9d3e3"/>
        <stop offset="35%" stop-color="#e5e8f1"/>
        <stop offset="68%" stop-color="#cfd6e8"/>
        <stop offset="100%" stop-color="#b8c4dc"/>
      </linearGradient>

      <linearGradient id="holoGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#7ef2e6" stop-opacity="0.52"/>
        <stop offset="35%" stop-color="#ffe885" stop-opacity="0.48"/>
        <stop offset="70%" stop-color="#c49bff" stop-opacity="0.50"/>
        <stop offset="100%" stop-color="#88d8ff" stop-opacity="0.52"/>
      </linearGradient>

      <pattern id="guilloche" width="140" height="70"
               patternUnits="userSpaceOnUse">
        <path d="M0 14 Q35 2 70 14 T140 14" fill="none" stroke="#6c7d9c" stroke-width="1" opacity="0.22"/>
        <path d="M0 28 Q35 42 70 28 T140 28" fill="none" stroke="#5b6c8c" stroke-width="0.9" opacity="0.18"/>
        <path d="M0 42 Q35 28 70 42 T140 42" fill="none" stroke="#6c7d9c" stroke-width="1" opacity="0.20"/>
        <path d="M0 56 Q35 68 70 56 T140 56" fill="none" stroke="#7d8da9" stroke-width="0.9" opacity="0.18"/>
        <ellipse cx="70" cy="35" rx="28" ry="16" fill="none" stroke="#637494" stroke-width="0.8" opacity="0.16"/>
      </pattern>

      <clipPath id="cardClip">
        <rect x="16" y="16" width="1368" height="868" rx="46"/>
      </clipPath>

      <clipPath id="portraitClip">
        <rect x="64" y="218" width="328" height="445" rx="22"/>
      </clipPath>

      <clipPath id="holoClip">
        <rect x="1055" y="575" width="248" height="175" rx="26"/>
      </clipPath>
    </defs>

    <g clip-path="url(#cardClip)">
      <!-- Baza + gilosz -->
      <rect x="16" y="16" width="1368" height="868" fill="url(#cardBg)"/>
      <rect x="16" y="16" width="1368" height="868" fill="url(#guilloche)"/>

      <!-- Delikatny szkic Pałacu Kultury w tle po prawej -->
      <g transform="translate(760, 82)" fill="#4c5c7a" opacity="0.24">
        <!-- Podstawa i skrzydła -->
        <rect x="20" y="520" width="475" height="95" rx="6"/>
        <rect x="0" y="555" width="85" height="60"/>
        <rect x="425" y="555" width="85" height="60"/>
        <!-- Korpus -->
        <rect x="95" y="425" width="325" height="98"/>
        <rect x="145" y="330" width="225" height="98"/>
        <rect x="190" y="245" width="135" height="88"/>
        <rect x="220" y="178" width="75" height="68"/>
        <!-- Iglica -->
        <polygon points="257.5,58 232,178 283,178"/>
        <rect x="255" y="8" width="5" height="58"/>
        <!-- Zegar i okna -->
        <circle cx="257.5" cy="212" r="14" fill="#e5e8f1" opacity="0.7"/>
        <g fill="#e5e8f1" opacity="0.55">
          <rect x="122" y="452" width="16" height="42"/>
          <rect x="154" y="452" width="16" height="42"/>
          <rect x="186" y="452" width="16" height="42"/>
          <rect x="314" y="452" width="16" height="42"/>
          <rect x="346" y="452" width="16" height="42"/>
          <rect x="378" y="452" width="16" height="42"/>
        </g>
      </g>

      <!-- Górny lewy znaczek N (dokładny geometryczny kształt z górnego dowodu) -->
      <g transform="translate(76, 62)" fill="#182033">
        <!-- Lewa belka -->
        <polygon points="0,0 26,0 26,118 0,118"/>
        <!-- Przekątna -->
        <polygon points="26,0 56,0 104,76 104,118 78,118 26,34"/>
        <!-- Prawa belka -->
        <polygon points="78,0 104,0 104,118 78,118"/>
        <!-- Subtelny akcent w środku -->
        <polygon points="36,62 58,62 72,86 50,86" fill="#5e6e8d" opacity="0.45"/>
      </g>

      <!-- Pionowa kreska separatora -->
      <line x1="216" y1="58" x2="216" y2="184" stroke="#2c374d" stroke-width="4"/>

      <!-- NOCTA + RZECZPOSPOLITA NOCTA -->
      <text x="245" y="132" font-family="Arial, Helvetica, sans-serif"
            font-size="88" font-weight="800" letter-spacing="2" fill="#182033">
        NOCTA
      </text>
      <text x="248" y="176" font-family="Arial, Helvetica, sans-serif"
            font-size="34" font-weight="700" letter-spacing="2.5" fill="#232d42">
        RZECZPOSPOLITA NOCTA
      </text>

      <!-- DOWÓD OSOBISTY / IDENTITY CARD -->
      <text x="805" y="102" font-family="Arial, Helvetica, sans-serif"
            font-size="44" font-weight="700" letter-spacing="1" fill="#1a2234">
        DOWÓD
      </text>
      <text x="805" y="146" font-family="Arial, Helvetica, sans-serif"
            font-size="44" font-weight="700" letter-spacing="1" fill="#1a2234">
        OSOBISTY
      </text>
      <text x="805" y="186" font-family="Arial, Helvetica, sans-serif"
            font-size="29" font-weight="500" letter-spacing="2" fill="#3a465e">
        IDENTITY CARD
      </text>

      <!-- Flaga Polski w prawym górnym rogu -->
      <g transform="translate(1152, 68)">
        <rect x="0" y="0" width="184" height="59" rx="8" fill="#f7f8fb"/>
        <rect x="0" y="59" width="184" height="59" rx="8" fill="#c92a37"/>
        <rect x="0" y="55" width="184" height="8" fill="#c92a37"/>
        <rect x="0" y="0" width="184" height="118" rx="10"
              fill="none" stroke="#8f9bb0" stroke-width="2" opacity="0.65"/>
      </g>

      <!-- Zdjęcie gracza -->
      <rect x="64" y="218" width="328" height="445" rx="22" fill="#cfd6e3"/>
      <image href="data:${mimeType};base64,${avatar.toString("base64")}"
             x="64" y="218" width="328" height="445"
             preserveAspectRatio="xMidYMin slice"
             clip-path="url(#portraitClip)"/>
      <rect x="64" y="218" width="328" height="445" rx="22"
            fill="none" stroke="#5b6880" stroke-width="3" opacity="0.55"/>

      <!-- 7. TERMIN WAŻNOŚCI pod zdjęciem -->
      <text x="64" y="726" font-family="Arial, Helvetica, sans-serif"
            font-size="23" font-weight="700" fill="#1d2638">
        7. TERMIN WAŻNOŚCI / EXPIRY DATE
      </text>
      <text x="72" y="786" font-family="Arial, Helvetica, sans-serif"
            font-size="52" font-weight="800" letter-spacing="1" fill="#151d2d">
        ${expiryDate}
      </text>

      <!-- Pola 1–6 -->
      <g font-family="Arial, Helvetica, sans-serif">
        <!-- 1. NAZWISKO -->
        <text x="436" y="256" font-size="23" font-weight="700" fill="#1d2638">
          1. NAZWISKO / SURNAME
        </text>
        <text x="444" y="312" font-size="54" font-weight="800" fill="#141c2c">
          ${lastName.toUpperCase()}
        </text>

        <!-- 2. IMIĘ -->
        <text x="436" y="366" font-size="23" font-weight="700" fill="#1d2638">
          2. IMIĘ / GIVEN NAME
        </text>
        <text x="444" y="422" font-size="54" font-weight="800" fill="#141c2c">
          ${firstName.toUpperCase()}
        </text>

        <!-- 3. DATA URODZENIA -->
        <text x="436" y="476" font-size="23" font-weight="700" fill="#1d2638">
          3. DATA URODZENIA / DATE OF BIRTH
        </text>
        <text x="444" y="528" font-size="48" font-weight="800" fill="#141c2c">
          ${birthDate}
        </text>

        <!-- 4. PŁEĆ -->
        <text x="436" y="576" font-size="23" font-weight="700" fill="#1d2638">
          4. PŁEĆ / SEX
        </text>
        <text x="444" y="622" font-size="46" font-weight="800" fill="#141c2c">
          ${gender}
        </text>

        <!-- 5. NUMER DOWODU -->
        <text x="436" y="666" font-size="23" font-weight="700" fill="#1d2638">
          5. NUMER DOWODU / IDENTITY CARD No.
        </text>
        <text x="444" y="716" font-size="44" font-weight="800" fill="#141c2c">
          ${rpNumber}
        </text>

        <!-- 6. OBYWATELSTWO -->
        <text x="436" y="762" font-size="23" font-weight="700" fill="#1d2638">
          6. OBYWATELSTWO / NATIONALITY
        </text>
        <text x="444" y="814" font-size="46" font-weight="800" fill="#141c2c">
          ${nationality.toUpperCase()}
        </text>
      </g>

      <!-- Hologram N / NOCTA w prawym dolnym rogu -->
      <g clip-path="url(#holoClip)">
        <rect x="1055" y="575" width="248" height="175" rx="26" fill="#dbe3f0"/>
        <rect x="1055" y="575" width="248" height="175" rx="26" fill="url(#holoGrad)"/>
        <g transform="translate(1144, 594)" fill="#2a3650" opacity="0.55">
          <polygon points="0,0 18,0 18,78 0,78"/>
          <polygon points="18,0 38,0 70,50 70,78 52,78 18,22"/>
          <polygon points="52,0 70,0 70,78 52,78"/>
        </g>
        <text x="1179" y="728" text-anchor="middle"
              font-family="Arial, Helvetica, sans-serif"
              font-size="34" font-weight="800" letter-spacing="3"
              fill="#222d44" opacity="0.65">
          NOCTA
        </text>
        <rect x="1055" y="575" width="248" height="175" rx="26"
              fill="none" stroke="#ffffff" stroke-width="2" opacity="0.55"/>
      </g>

      <!-- 8. PODPIS POSIADACZA -->
      <text x="900" y="726" font-family="Arial, Helvetica, sans-serif"
            font-size="22" font-weight="700" fill="#1d2638">
        8. PODPIS POSIADACZA / HOLDER'S SIGNATURE
      </text>
      <text x="1055" y="805" text-anchor="middle"
            font-family="Georgia, 'Times New Roman', serif"
            font-size="56" font-style="italic" fill="#182033">
        ${fullName}
      </text>

      <!-- Zewnętrzna ramka karty -->
      <rect x="16" y="16" width="1368" height="868" rx="46"
            fill="none" stroke="#9aa7bd" stroke-width="3" opacity="0.6"/>
    </g>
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
