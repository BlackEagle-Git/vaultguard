const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 3000;

// ── Data paths ──────────────────────────────────────────────────────────────
const DATA_DIR = path.join(__dirname, 'data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Crypto helpers ──────────────────────────────────────────────────────────
const ALGORITHM = 'aes-256-gcm';
const PBKDF2_ITERATIONS = 600000; // OWASP recommended
const KEY_LENGTH = 32;            // 256 bits
const SALT_LENGTH = 32;
const IV_LENGTH = 16;

/**
 * Derive a 256-bit key from the master password using PBKDF2.
 */
function deriveKey(masterPassword, salt) {
  return crypto.pbkdf2Sync(masterPassword, salt, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha512');
}

/**
 * Encrypt plaintext with AES-256-GCM.
 * Returns a combined string: salt:iv:authTag:ciphertext  (all hex-encoded)
 */
function encrypt(plaintext, masterPassword) {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(masterPassword, salt);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypt an AES-256-GCM ciphertext string.
 * Returns the plaintext or throws on wrong password / tampered data.
 */
function decrypt(encryptedString, masterPassword) {
  const [saltHex, ivHex, authTagHex, ciphertext] = encryptedString.split(':');

  const salt = Buffer.from(saltHex, 'hex');
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const key = deriveKey(masterPassword, salt);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// ── Data helpers ────────────────────────────────────────────────────────────
function loadVault() {
  if (!fs.existsSync(VAULT_FILE)) return [];
  const raw = fs.readFileSync(VAULT_FILE, 'utf8');
  try { return JSON.parse(raw); } catch { return []; }
}

function saveVault(entries) {
  fs.writeFileSync(VAULT_FILE, JSON.stringify(entries, null, 2), 'utf8');
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return null;
  const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
  try { return JSON.parse(raw); } catch { return null; }
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

/**
 * Hash the master password for verification (separate salt from encryption).
 */
function hashMasterPassword(password) {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 64, 'sha512').toString('hex');
  return { salt: salt.toString('hex'), hash };
}

function verifyMasterPassword(password, storedSalt, storedHash) {
  const hash = crypto.pbkdf2Sync(password, Buffer.from(storedSalt, 'hex'), PBKDF2_ITERATIONS, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
}

// ── Session store (in-memory, single-user) ──────────────────────────────────
const sessions = new Map();

function createSession(masterPassword) {
  const token = uuidv4();
  sessions.set(token, { masterPassword, createdAt: Date.now() });
  return token;
}

function getSession(token) {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  // Auto-expire after 30 minutes
  if (Date.now() - session.createdAt > 30 * 60 * 1000) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function authMiddleware(req, res, next) {
  const token = req.headers['x-session-token'];
  const session = getSession(token);
  if (!session) return res.status(401).json({ error: 'Unauthorized – please log in' });
  req.masterPassword = session.masterPassword;
  next();
}

// ═══════════════════════════════════════════════════════════════════════════
//  API ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// ── Check if vault is initialized ───────────────────────────────────────────
app.get('/api/status', (req, res) => {
  const config = loadConfig();
  res.json({ initialized: !!config });
});

// ── Setup master password (first-time only) ─────────────────────────────────
app.post('/api/setup', (req, res) => {
  const config = loadConfig();
  if (config) return res.status(400).json({ error: 'Vault already initialized' });

  const { masterPassword } = req.body;
  if (!masterPassword || masterPassword.length < 8) {
    return res.status(400).json({ error: 'Master password must be at least 8 characters' });
  }

  const { salt, hash } = hashMasterPassword(masterPassword);
  saveConfig({ salt, hash, createdAt: new Date().toISOString() });
  saveVault([]);

  const token = createSession(masterPassword);
  res.json({ success: true, token });
});

// ── Login ───────────────────────────────────────────────────────────────────
app.post('/api/login', (req, res) => {
  const config = loadConfig();
  if (!config) return res.status(400).json({ error: 'Vault not initialized' });

  const { masterPassword } = req.body;
  if (!verifyMasterPassword(masterPassword, config.salt, config.hash)) {
    return res.status(401).json({ error: 'Invalid master password' });
  }

  const token = createSession(masterPassword);
  res.json({ success: true, token });
});

// ── Logout ──────────────────────────────────────────────────────────────────
app.post('/api/logout', (req, res) => {
  const token = req.headers['x-session-token'];
  if (token) sessions.delete(token);
  res.json({ success: true });
});

// ── Get all entries (passwords remain encrypted) ────────────────────────────
app.get('/api/entries', authMiddleware, (req, res) => {
  const entries = loadVault();
  // Strip encrypted password from listing – client must request decryption
  const safe = entries.map(e => ({
    ...e,
    password: '••••••••'
  }));
  res.json(safe);
});

// ── Add new entry ───────────────────────────────────────────────────────────
app.post('/api/entries', authMiddleware, (req, res) => {
  const { service, url, email, username, password, phone, mfaEnabled, mfaMethod, notes, category } = req.body;

  if (!service || !password) {
    return res.status(400).json({ error: 'Service name and password are required' });
  }

  const entry = {
    id: uuidv4(),
    service: service || '',
    url: url || '',
    email: email || '',
    username: username || '',
    password: encrypt(password, req.masterPassword),
    phone: phone || '',
    mfaEnabled: !!mfaEnabled,
    mfaMethod: mfaMethod || 'none',
    notes: notes || '',
    category: category || 'General',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const entries = loadVault();
  entries.push(entry);
  saveVault(entries);

  res.json({ ...entry, password: '••••••••' });
});

// ── Update entry ────────────────────────────────────────────────────────────
app.put('/api/entries/:id', authMiddleware, (req, res) => {
  const entries = loadVault();
  const idx = entries.findIndex(e => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Entry not found' });

  const { service, url, email, username, password, phone, mfaEnabled, mfaMethod, notes, category } = req.body;

  if (service !== undefined) entries[idx].service = service;
  if (url !== undefined) entries[idx].url = url;
  if (email !== undefined) entries[idx].email = email;
  if (username !== undefined) entries[idx].username = username;
  if (phone !== undefined) entries[idx].phone = phone;
  if (mfaEnabled !== undefined) entries[idx].mfaEnabled = !!mfaEnabled;
  if (mfaMethod !== undefined) entries[idx].mfaMethod = mfaMethod;
  if (notes !== undefined) entries[idx].notes = notes;
  if (category !== undefined) entries[idx].category = category;

  // Only re-encrypt if password changed
  if (password !== undefined && password !== '') {
    entries[idx].password = encrypt(password, req.masterPassword);
  }

  entries[idx].updatedAt = new Date().toISOString();
  saveVault(entries);

  res.json({ ...entries[idx], password: '••••••••' });
});

// ── Delete entry ────────────────────────────────────────────────────────────
app.delete('/api/entries/:id', authMiddleware, (req, res) => {
  let entries = loadVault();
  const idx = entries.findIndex(e => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Entry not found' });

  entries.splice(idx, 1);
  saveVault(entries);
  res.json({ success: true });
});

// ── Decrypt a single password (real-time reveal) ────────────────────────────
app.post('/api/entries/:id/decrypt', authMiddleware, (req, res) => {
  const entries = loadVault();
  const entry = entries.find(e => e.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  try {
    const plaintext = decrypt(entry.password, req.masterPassword);
    res.json({ password: plaintext });
  } catch (err) {
    res.status(500).json({ error: 'Decryption failed – vault may be corrupted' });
  }
});

// ── Generate random password ────────────────────────────────────────────────
app.get('/api/generate-password', (req, res) => {
  const length = Math.min(Math.max(parseInt(req.query.length) || 20, 8), 128);
  const uppercase = req.query.uppercase !== 'false';
  const lowercase = req.query.lowercase !== 'false';
  const numbers = req.query.numbers !== 'false';
  const symbols = req.query.symbols !== 'false';

  let charset = '';
  if (uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (numbers) charset += '0123456789';
  if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';
  if (!charset) charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  const bytes = crypto.randomBytes(length);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset[bytes[i] % charset.length];
  }

  res.json({ password });
});

// ── Vault statistics ────────────────────────────────────────────────────────
app.get('/api/stats', authMiddleware, (req, res) => {
  const entries = loadVault();
  const categories = {};
  let mfaCount = 0;

  entries.forEach(e => {
    categories[e.category || 'General'] = (categories[e.category || 'General'] || 0) + 1;
    if (e.mfaEnabled) mfaCount++;
  });

  res.json({
    totalEntries: entries.length,
    mfaEnabled: mfaCount,
    mfaDisabled: entries.length - mfaCount,
    categories
  });
});

// ── Export vault (encrypted JSON) ───────────────────────────────────────────
app.get('/api/export', authMiddleware, (req, res) => {
  const entries = loadVault();
  const exportData = {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    entries
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename=vault-backup.json');
  res.json(exportData);
});

// ── SPA fallback ────────────────────────────────────────────────────────────
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start server ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n  🔐  VaultGuard Password Manager`);
  console.log(`  ────────────────────────────────`);
  console.log(`  Running at  http://localhost:${PORT}`);
  console.log(`  Data dir    ${DATA_DIR}\n`);
});
