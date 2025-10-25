const express = require("express");
const fs = require("fs");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const path = require("path");

const app = express();
const PORT = 3000;
const SECRET = "1sdah018JsAs*1";

app.use(express.json());

// === FILE PATHS ===
const USERS_PATH = "./database/users.json";
const CHAR_PATH = "./database/char.json";
const EVENTS_PATH = "./database/events.json";

// === FILE CHECK ===
if (!fs.existsSync("./database")) fs.mkdirSync("./database");
if (!fs.existsSync(USERS_PATH)) fs.writeFileSync(USERS_PATH, "[]");
if (!fs.existsSync(CHAR_PATH)) fs.writeFileSync(CHAR_PATH, JSON.stringify({ names: ["Ryuu", "Akira", "Mina"] }, null, 2));
if (!fs.existsSync(EVENTS_PATH)) fs.writeFileSync(EVENTS_PATH, JSON.stringify([], null, 2));

// === DATABASE HELPERS ===
function readDB() {
  return JSON.parse(fs.readFileSync(USERS_PATH, "utf8"));
}
function writeDB(data) {
  fs.writeFileSync(USERS_PATH, JSON.stringify(data, null, 2));
}

// === UTILS ===
function generateId() {
  const n = "1234567890";
  let id = "";
  for (let i = 0; i < 10; i++) id += n[Math.floor(Math.random() * n.length)];
  return parseInt(id);
}

function generateName() {
  const names = JSON.parse(fs.readFileSync(CHAR_PATH, "utf8")).names;
  return names[Math.floor(Math.random() * names.length)];
}

function generateToken(userId) {
  return jwt.sign({ user_id: userId }, SECRET, { expiresIn: "24h" });
}

function verifyToken(token) {
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

// === ERROR HANDLER ===
const ERRORS = {
  EXPIRED_TOKEN: { error: "error:expiredToken", message: "Your session token has expired. Please log in again." },
  INVALID_TOKEN: { error: "error:invalidToken", message: "Your access token is invalid or malformed." },
  INVALID_ACCOUNT: { error: "error:invalidAccountId", message: "The account ID does not exist." },
  INCORRECT_CREDENTIALS: { error: "error:incorrectCredentials", message: "The username or password is incorrect." },
  ACCOUNT_BANNED: { error: "error:accountBanned", message: "This account has been banned." },
  USERNAME_EXISTS: { error: "error:usernameExists", message: "That username is already taken." },
  MISSING_FIELDS: { error: "error:missingFields", message: "Required fields are missing." },
  INSUFFICIENT_MONEY: { error: "error:insufficientMoney", message: "You do not have enough money." },
  INVALID_OBJECT: { error: "error:invalidObject", message: "Invalid or unknown CallObject." },
  SERVER_ERROR: { error: "error:serverError", message: "Internal server error." }
};

function sendError(res, type, status = 400) {
  const err = ERRORS[type] || ERRORS.SERVER_ERROR;
  return res.status(status).json({ success: false, ...err });
}

function sendSuccess(res, data, message = "Success") {
  return res.status(200).json({ success: true, message, data });
}

// === SIGNUP ===
app.post("/signup", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return sendError(res, "MISSING_FIELDS");

  const db = readDB();
  if (db.some(u => u.username === username)) return sendError(res, "USERNAME_EXISTS");

  const hashed = bcrypt.hashSync(password, 10);
  const newUser = {
    user_id: generateId(),
    username,
    password: hashed,
    created_at: new Date().toISOString(),
    is_banned: false,
    money: 5000,
    volleyball: 0,
    tickets: 0,
    characters: []
  };

  db.push(newUser);
  writeDB(db);

  const token = generateToken(newUser.user_id);
  return sendSuccess(res, { accessToken: token, user_id: newUser.user_id, expires_in: "24h" }, "Signup successful");
});

// === LOGIN ===
app.post("/login", (req, res) => {
  const { username, password, accessToken } = req.body;

  if (accessToken) {
    const decoded = verifyToken(accessToken);
    if (!decoded) return sendError(res, "EXPIRED_TOKEN", 401);
    const db = readDB();
    const user = db.find(u => u.user_id === decoded.user_id);
    if (!user) return sendError(res, "INVALID_ACCOUNT");
    if (user.is_banned) return sendError(res, "ACCOUNT_BANNED", 403);
    return sendSuccess(res, { accessToken, user_id: user.user_id, expires_in: "24h" }, "Login successful");
  }
  if (!username || !password) return sendError(res, "MISSING_FIELDS");

  const db = readDB();
  const user = db.find(u => u.username === username);
  if (!user) return sendError(res, "INCORRECT_CREDENTIALS");

  const valid = bcrypt.compareSync(password, user.password);
  if (!valid) return sendError(res, "INCORRECT_CREDENTIALS");
  if (user.is_banned) return sendError(res, "ACCOUNT_BANNED", 403);

  const token = generateToken(user.user_id);
  return sendSuccess(res, { accessToken: token, user_id: user.user_id, expires_in: "24h" }, "Login successful");
});

// === API EVENTS ===
app.post("/api", (req, res) => {
  const { accessToken, accountId, object } = req.body;
  if (!accessToken || !accountId || !object) return sendError(res, "MISSING_FIELDS");

  const decoded = verifyToken(accessToken);
  if (!decoded) return sendError(res, "EXPIRED_TOKEN", 401);

  const db = readDB();
  const user = db.find(u => u.user_id === accountId);
  if (!user) return sendError(res, "INVALID_ACCOUNT");

  const { CallObject } = object;
  const validObjects = [
    "spin:shop001",
    "login:checkforban",
    "login:isvalidaccount",
    "event:checkAllEvents"
  ];
  if (!validObjects.includes(CallObject)) return sendError(res, "INVALID_OBJECT");

  switch (CallObject) {
    // 🎰 Spin (Gacha)
    case "spin:shop001": {
      const cost = 1000;
      if (user.money < cost) return sendError(res, "INSUFFICIENT_MONEY");
      user.money -= cost;

      const rate = 0.12;
      const random = Math.random();

      if (random < rate) {
        const char = {
          char_id: generateId(),
          char_name: generateName(),
          char_rank: "S+",
          char_role: "Assassin",
          default_stats: { jump: 150, attack: 200, defense: 100, speed: 200, stamina: 150 },
          max_stats: { jump: 250, attack: 300, defense: 200, speed: 300, stamina: 250 }
        };
        user.characters.push(char);
        writeDB(db);
        return sendSuccess(res, char, "S+ Character obtained!");
      }

      const normalChar = {
        char_id: generateId(),
        char_name: generateName(),
        char_rank: "C",
        char_role: "Support",
        default_stats: { jump: 100, attack: 100, defense: 100, speed: 100, stamina: 100 },
        max_stats: { jump: 150, attack: 150, defense: 150, speed: 150, stamina: 150 }
      };
      user.characters.push(normalChar);
      writeDB(db);
      return sendSuccess(res, normalChar, "Normal character obtained.");
    }

    // 🚫 Check Ban
    case "login:checkforban":
      return sendSuccess(res, { banned: user.is_banned }, "Ban check complete.");

    // ✅ Check Account
    case "login:isvalidaccount":
      return sendSuccess(res, {
        user_id: user.user_id,
        username: user.username,
        created_at: user.created_at
      }, "Account verified.");

    // 🎉 Events
    case "event:checkAllEvents":
      const events = JSON.parse(fs.readFileSync(EVENTS_PATH, "utf8"));
      return sendSuccess(res, { events }, "Fetched all events.");
  }
});

app.listen(PORT, () => console.log(`🔥 Server running on port ${PORT}!`));

