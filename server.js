const express  = require('express');
const { google } = require('googleapis');
const fs        = require('fs');
const path      = require('path');
require('dotenv').config();

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── CREDENTIALS ──────────────────────────────────────────────────────────────
const CREDS       = require('./credentials.json');
const CLIENT_ID   = CREDS.web.client_id;
const CLIENT_SECRET = CREDS.web.client_secret;
const REDIRECT_URI  = process.env.REDIRECT_URI || `http://localhost:${PORT}/auth/callback`;

const SHEET_ID  = '1beTgBssBpY6n5XU4pIX9JMajxCLDP6LkoEpea4zlgHY';
const SHEETS    = ['Sales', 'Inquiry', 'Members', 'Trainers', 'Feedback'];
const TOKENS_FILE = path.join(__dirname, 'tokens.json');

// ─── OAUTH CLIENT ─────────────────────────────────────────────────────────────
const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

// Load saved tokens on startup
if (fs.existsSync(TOKENS_FILE)) {
    try {
        oauth2Client.setCredentials(JSON.parse(fs.readFileSync(TOKENS_FILE)));
        console.log('✅ Tokens loaded — already authenticated.');
    } catch(e) {
        console.log('⚠️  Could not load tokens:', e.message);
    }
}

// Auto-save refreshed tokens
oauth2Client.on('tokens', (newTokens) => {
    const existing = fs.existsSync(TOKENS_FILE)
        ? JSON.parse(fs.readFileSync(TOKENS_FILE))
        : {};
    const merged = { ...existing, ...newTokens };
    fs.writeFileSync(TOKENS_FILE, JSON.stringify(merged, null, 2));
    console.log('🔄 Tokens auto-refreshed and saved.');
});

// ─── STATIC FILES ─────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ─── ROOT — Landing page ──────────────────────────────────────────────────────
app.get('/', (req, res) => {
    res.send(`<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<title>Bodyzone Dashboard</title>
<link href="https://fonts.googleapis.com/css2?family=Lexend:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  body{font-family:'Lexend',sans-serif;background:#0b0f19;color:#f8fafc;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;gap:2rem;}
  h1{font-size:2rem;font-weight:800;letter-spacing:-0.5px;}
  .sub{color:#64748b;font-size:1rem;margin-top:-1rem;}
  .cards{display:flex;gap:1.5rem;}
  .card{background:#1a202c;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:2rem 2.5rem;text-align:center;text-decoration:none;color:inherit;transition:0.2s;min-width:200px;}
  .card:hover{transform:translateY(-3px);border-color:#3b82f6;}
  .icon{font-size:2.5rem;margin-bottom:1rem;}
  .label{font-weight:700;font-size:1.1rem;}
  .desc{color:#64748b;font-size:0.85rem;margin-top:0.3rem;}
  .auth-banner{background:#1e3a5f;border:1px solid #3b82f6;border-radius:12px;padding:1rem 2rem;text-align:center;font-size:0.9rem;}
  .auth-banner a{color:#60a5fa;font-weight:700;}
</style></head>
<body>
  <h1>⚡ Bodyzone CMD System</h1>
  <p class="sub">Live Dashboard Suite</p>
  ${!fs.existsSync(TOKENS_FILE) ? `<div class="auth-banner">⚠️ Not connected to Google yet. <a href="/auth/google">Click here to connect Google Account →</a></div>` : `<div class="auth-banner" style="background:#14532d;border-color:#16a34a;">✅ Google Sheets connected and ready.</div>`}
  <div class="cards">
    <a class="card" href="/mis">
      <div class="icon">📊</div>
      <div class="label">MIS Portal</div>
      <div class="desc">Data sync from Google Sheets</div>
    </a>
    <a class="card" href="/cmd">
      <div class="icon">🎯</div>
      <div class="label">CMD War Room</div>
      <div class="desc">Executive analytics dashboard</div>
    </a>
  </div>
</body></html>`);
});

app.get('/mis', (req, res) => res.sendFile(path.join(__dirname, 'public', 'MIS_Backend_Dashboard.html')));
app.get('/cmd', (req, res) => res.sendFile(path.join(__dirname, 'public', 'CMD_WarRoom.html')));

// ─── AUTH ROUTES ──────────────────────────────────────────────────────────────
app.get('/auth/google', (req, res) => {
    const url = oauth2Client.generateAuthUrl({
        access_type: 'offline',
        scope: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
        prompt: 'consent'
    });
    res.redirect(url);
});

app.get('/auth/callback', async (req, res) => {
    const { code, error } = req.query;
    if (error) return res.send(`<h2>Auth Error: ${error}</h2><a href="/">Go back</a>`);
    try {
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);
        fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
        console.log('✅ Google account connected! Tokens saved.');
        res.redirect('/');
    } catch (err) {
        res.send(`<h2>Token Error: ${err.message}</h2><a href="/">Go back</a>`);
    }
});

app.get('/api/auth-status', (req, res) => {
    res.json({ authenticated: fs.existsSync(TOKENS_FILE) });
});

// ─── DATE HELPERS ─────────────────────────────────────────────────────────────

// Convert Google Sheets serial number → YYYY-MM-DD
// Sheets epoch: Dec 30, 1899 = serial 0
function serialToYMD(n) {
    if (typeof n !== 'number' || n < 1 || n > 200000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

// Convert text date strings → YYYY-MM-DD
const MONTH_MAP = {jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',
                   jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'};
function textToYMD(v) {
    if (!v) return null;
    v = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.substring(0, 10);          // Already YYYY-MM-DD
    // "17 May 2025" or "17 May, 2025"
    let m = v.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*[,\s]*(\d{4})$/);
    if (m) { const mo = MONTH_MAP[m[2].toLowerCase()]||'01'; return `${m[3]}-${mo}-${m[1].padStart(2,'0')}`; }
    // DD/MM/YYYY — only treat as date if month ≤ 12 AND day ≤ 31
    m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m && Number(m[2]) <= 12) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    return null;
}

// Returns true if column header name looks like a date column
function isDateCol(name) {
    return /date/i.test(name);
}

// ─── MAIN SYNC API ────────────────────────────────────────────────────────────
app.get('/api/sync', async (req, res) => {
    if (!fs.existsSync(TOKENS_FILE)) {
        return res.status(401).json({
            error: 'Not authenticated',
            action: 'Please visit /auth/google to connect your Google account first.'
        });
    }

    try {
        const sheetsAPI = google.sheets({ version: 'v4', auth: oauth2Client });
        const database  = {};

        for (const sheetName of SHEETS) {
            // UNFORMATTED_VALUE → dates come as serial numbers (reliable, locale-independent)
            // Numbers come as numbers. Text stays as text.
            const response = await sheetsAPI.spreadsheets.values.get({
                spreadsheetId: SHEET_ID,
                range: sheetName,
                valueRenderOption: 'UNFORMATTED_VALUE'
            });

            const values = response.data.values || [];
            if (values.length < 2) {
                database[sheetName.toLowerCase()] = [];
                continue;
            }

            const headers = values[0].map(h => String(h).trim());

            const rows = values.slice(1).map(row => {
                const obj = {};
                headers.forEach((h, i) => {
                    let v = (row[i] !== undefined && row[i] !== '') ? row[i] : null;

                    if (v !== null && isDateCol(h)) {
                        // Number = serial date from Sheets → convert to YYYY-MM-DD
                        if (typeof v === 'number') {
                            v = serialToYMD(v) || v;
                        }
                        // String = text date like "17 May 2025" → convert to YYYY-MM-DD
                        else if (typeof v === 'string') {
                            v = textToYMD(v) || v;
                        }
                    }
                    obj[h] = v;
                });
                return obj;
            }).filter(row => Object.values(row).some(v => v !== null));

            database[sheetName.toLowerCase()] = rows;
            console.log(`  ✓ ${sheetName}: ${rows.length} rows`);
        }

        console.log(`✅ Sync complete at ${new Date().toLocaleTimeString()}`);
        res.json({ status: 'success', timestamp: new Date().toISOString(), data: database });

    } catch (err) {
        console.error('Sync error:', err.message);
        if (err.code === 401 || err.message.includes('invalid_grant')) {
            if (fs.existsSync(TOKENS_FILE)) fs.unlinkSync(TOKENS_FILE);
            return res.status(401).json({ error: 'Token expired. Please re-authenticate.', action: 'Visit /auth/google' });
        }
        res.status(500).json({ error: err.message });
    }
});

// ─── DEBUG API — see first 3 rows of each sheet ───────────────────────────────
app.get('/api/debug', async (req, res) => {
    if (!fs.existsSync(TOKENS_FILE)) return res.status(401).json({ error: 'Not authenticated' });
    try {
        const sheetsAPI = google.sheets({ version: 'v4', auth: oauth2Client });
        const result = {};
        for (const sheetName of SHEETS) {
            const response = await sheetsAPI.spreadsheets.values.get({
                spreadsheetId: SHEET_ID, range: `${sheetName}!A1:L4`,
                valueRenderOption: 'UNFORMATTED_VALUE'
            });
            result[sheetName] = response.data.values || [];
        }
        res.json(result);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

// ─── START ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
    console.log('');
    console.log('🚀 Bodyzone Dashboard Server started!');
    console.log(`   Home:    http://localhost:${PORT}`);
    console.log(`   MIS:     http://localhost:${PORT}/mis`);
    console.log(`   CMD:     http://localhost:${PORT}/cmd`);
    console.log(`   Sync API:http://localhost:${PORT}/api/sync`);
    console.log('');
    if (!fs.existsSync(TOKENS_FILE)) {
        console.log('⚠️  ACTION REQUIRED: Open this in your browser to connect Google:');
        console.log(`   → http://localhost:${PORT}/auth/google`);
    }
});
