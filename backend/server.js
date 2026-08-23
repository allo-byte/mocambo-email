/**
 * server.js
 * ------------------------------------------------------------------
 * Sirve UNA sola interfaz (frontend/index.html: Link Notes + módulo
 * Correo Temporal) y expone la API REST del correo temporal.
 * ------------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const ENV_PATH = path.join(__dirname, '..', 'config', '.env');
const ENV_EXAMPLE_PATH = path.join(__dirname, '..', 'config', '.env.example');

if (!fs.existsSync(ENV_PATH) && fs.existsSync(ENV_EXAMPLE_PATH)) {
  fs.copyFileSync(ENV_EXAMPLE_PATH, ENV_PATH);
  console.log('ℹ️  config/.env no existía, se generó automáticamente desde config/.env.example');
}

require('dotenv').config({ path: ENV_PATH });

const mailboxRoutes = require('./routes/mailbox');

const app = express();
const PORT = process.env.PORT || 3000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

// --- API REST del módulo Correo Temporal ---
app.use('/api/mailbox', mailboxRoutes);

app.get('/api/config', (req, res) => {
  res.json({
    pollIntervalMs: Number(process.env.POLL_INTERVAL_MS || 2000),
    providerName: process.env.PROVIDER_NAME || 'desconocido',
  });
});

// --- Frontend único (Link Notes + Correo Temporal) ---
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

app.use((err, req, res, next) => {
  console.error('Error no controlado:', err);
  res.status(500).json({ ok: false, error: 'Error interno del servidor.' });
});

app.listen(PORT, () => {
  console.log(`✅ Servidor corriendo en http://localhost:${PORT}`);
  console.log(`   Proveedor de correo temporal: ${process.env.PROVIDER_NAME || 'N/A'}`);
});
