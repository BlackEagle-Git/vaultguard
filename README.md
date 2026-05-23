# VaultGuard

A lightweight local password manager built with Node.js, Express, and AES-256-GCM encryption. VaultGuard stores encrypted credential entries in `data/vault.json` and protects access with a master password.

---

## 🚀 Project Overview

VaultGuard is designed as a single-user, local password vault with:
- Master password setup and login flow
- AES-256-GCM encrypted password storage
- Password entry creation, update, deletion, and decryption
- Random password generation
- Vault export as encrypted JSON
- Basic statistics and category support

---

## Features

- **Secure encryption** using AES-256-GCM
- **Master password hashing** with PBKDF2 + SHA-512
- **Session tokens** for authenticated API access
- **Simple file-based storage** in `data/` directory
- **Static single-page UI** served from `public/`

---

## 🔧 Installation

```bash
npm install
```

---

## ▶️ Run Locally

```bash
npm start
```

Then open `http://localhost:3000` in your browser.

---

## API Endpoints

### Authentication
- `GET /api/status` — check if vault is initialized
- `POST /api/setup` — initialize master password
- `POST /api/login` — log in and retrieve session token
- `POST /api/logout` — clear current session

### Vault Management
- `GET /api/entries` — list entries (passwords hidden)
- `POST /api/entries` — create a new entry
- `PUT /api/entries/:id` — update an entry
- `DELETE /api/entries/:id` — delete an entry
- `POST /api/entries/:id/decrypt` — reveal a specific password

### Utility
- `GET /api/generate-password` — generate a random password
- `GET /api/stats` — vault statistics
- `GET /api/export` — export vault data to encrypted JSON

---

## Configuration

This project uses the following files:
- `data/config.json` — stores master password hash and metadata
- `data/vault.json` — stores encrypted vault entries
- `public/index.html` — UI shell
- `public/js/app.js` — front-end logic
- `public/css/style.css` — styling

If you want to customize the storage location, update these constants in `server.js`:
```js
const DATA_DIR = path.join(__dirname, 'data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
```

---

## Customization Guide

### 1. Change server port

In `server.js`:
```js
const PORT = 3000;
```

### 2. Add new entry fields

Update the request handlers in `server.js`:
- `POST /api/entries`
- `PUT /api/entries/:id`

Also update the front-end UI in `public/index.html` and `public/js/app.js`.

### 3. Improve security

Consider adding:
- HTTPS support
- rate limiting
- stronger session persistence
- encrypted backups

### 4. Add tests

Add a test suite and replace the placeholder script in `package.json`:
```json
"test": "mocha"  
```

---

## Notes

- This project is intended for local use and learning.
- It does not yet include multi-user support or production hardened security.
- Always keep your master password safe and never commit `data/` files.

---

## Author

Ph.d. Sahraoui Mohammed Taher Amine

---

## License

ISC
