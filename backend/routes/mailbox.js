/**
 * routes/mailbox.js
 * ------------------------------------------------------------------
 * Endpoints REST del módulo "Correo Temporal". Actúa como proxy/BFF:
 *  - Oculta el token del proveedor (nunca llega al frontend).
 *  - Reintentos automáticos ante fallo de red.
 *  - Enriquece los mensajes con el código de verificación detectado.
 * ------------------------------------------------------------------
 */

const express = require('express');
const provider = require('../services/tempMailProvider');
const { extractVerificationCode } = require('../utils/codeExtractor');

const router = express.Router();

let currentMailbox = null; // { login, domain, address, token } — en memoria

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
