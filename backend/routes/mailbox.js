/**
 * routes/mailbox.js
 * ------------------------------------------------------------------
 * Endpoints REST del módulo "Correo Temporal". Actúa como proxy/BFF:
 *  - Oculta el token del proveedor (nunca llega al frontend).
 *  - Reintentos automáticos ante fallo de red.
 *  - Enriquece los mensajes con el código de verificación detectado.
 *  - Mantiene historial de correos recientes (1 hora).
 * ------------------------------------------------------------------
 */

const express = require('express');
const provider = require('../services/tempMailProvider');
const { extractVerificationCode } = require('../utils/codeExtractor');

const router = express.Router();

let currentMailbox = null; // { login, domain, address, token } — en memoria

// Historial de correos recientes (última hora)
const emailHistory = [];
const HISTORY_EXPIRY_MS = 60 * 60 * 1000; // 1 hora

function addToHistory(mailbox) {
  emailHistory.unshift({
    address: mailbox.address,
    token: mailbox.token,
    createdAt: new Date().toISOString(),
  });
  // Limpiar entradas expiradas
  const now = Date.now();
  while (emailHistory.length > 0 && (now - new Date(emailHistory[emailHistory.length - 1].createdAt).getTime()) > HISTORY_EXPIRY_MS) {
    emailHistory.pop();
  }
}

function getHistory() {
  const now = Date.now();
  return emailHistory
    .filter(entry => (now - new Date(entry.createdAt).getTime()) < HISTORY_EXPIRY_MS)
    .map(({ address, createdAt }) => ({ address, createdAt }));
}

const MAX_RETRIES = Number(process.env.MAX_RETRIES || 5);

async function withRetry(fn, retries = MAX_RETRIES) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

function toPublicMailbox(mailbox) {
  if (!mailbox) return null;
  const { login, domain, address } = mailbox;
  return { login, domain, address };
}

function logProviderError(context, err) {
  console.error(`❌ ${context}:`, err.code || '', err.message);
  if (err.response) {
    console.error('   Respuesta del proveedor:', err.response.status, err.response.data);
  }
}

router.post('/new', async (req, res) => {
  try {
    const mailbox = await withRetry(() => provider.generateRandomMailbox());
    // Guardar el anterior en historial si existe
    if (currentMailbox) {
      addToHistory(currentMailbox);
    }
    currentMailbox = mailbox;
    res.json({ ok: true, mailbox: toPublicMailbox(mailbox) });
  } catch (err) {
    logProviderError('Error generando casilla', err);
    res.status(502).json({
      ok: false,
      error: 'No se pudo generar una casilla nueva. Verifica tu conexión o el proveedor.',
      detail: err.message,
      code: err.code || null,
    });
  }
});

router.get('/current', (req, res) => {
  res.json({ ok: true, mailbox: toPublicMailbox(currentMailbox) });
});

router.get('/history', (req, res) => {
  res.json({ ok: true, history: getHistory() });
});

router.post('/reactivate', async (req, res) => {
  const { address } = req.body;
  if (!address) {
    return res.status(400).json({ ok: false, error: 'Se requiere una dirección de correo.' });
  }
  const entry = emailHistory.find(e => e.address === address);
  if (!entry) {
    return res.status(404).json({ ok: false, error: 'Correo no encontrado en el historial.' });
  }
  // Reactivar: mover al actual
  if (currentMailbox) {
    addToHistory(currentMailbox);
  }
  currentMailbox = { address: entry.address, token: entry.token, login: entry.address.split('@')[0], domain: entry.address.split('@')[1] };
  // Remover del historial ya que está activo
  const idx = emailHistory.indexOf(entry);
  if (idx > -1) emailHistory.splice(idx, 1);
  res.json({ ok: true, mailbox: toPublicMailbox(currentMailbox) });
});

router.get('/messages', async (req, res) => {
  if (!currentMailbox) {
    return res.status(400).json({ ok: false, error: 'No hay una casilla activa. Genera un correo primero.' });
  }
  try {
    const messages = await withRetry(() => provider.getMessages(currentMailbox.token));
    const sorted = [...messages].sort((a, b) => new Date(b.date) - new Date(a.date));
    res.json({ ok: true, mailbox: toPublicMailbox(currentMailbox), messages: sorted });
  } catch (err) {
    logProviderError('Error consultando bandeja', err);
    res.status(502).json({
      ok: false,
      error: 'Fallo al consultar la bandeja de entrada. Reintentando en el próximo ciclo.',
      detail: err.message,
    });
  }
});

router.get('/message/:id', async (req, res) => {
  if (!currentMailbox) {
    return res.status(400).json({ ok: false, error: 'No hay una casilla activa.' });
  }
  const { id } = req.params;
  try {
    const email = await withRetry(() => provider.readMessage(currentMailbox.token, id));
    const codeResult = extractVerificationCode({
      subject: email.subject,
      textBody: email.textBody,
      htmlBody: email.htmlBody,
    });
    res.json({ ok: true, email, code: codeResult });
  } catch (err) {
    logProviderError('Error leyendo mensaje', err);
    res.status(502).json({ ok: false, error: 'No se pudo leer el mensaje.', detail: err.message });
  }
});

module.exports = router;
