/**
 * tempMailProvider.js
 * ------------------------------------------------------------------
 * Capa de abstracción sobre la API del proveedor de correo temporal.
 * Proveedor: mail.tm (https://docs.mail.tm) — API pública activa, sin
 * API key propia; se crea una cuenta temporal (usuario/contraseña
 * generados aquí) para obtener un token, que nunca sale del backend.
 * ------------------------------------------------------------------
 */

const axios = require('axios');
const crypto = require('crypto');

const BASE_URL = process.env.PROVIDER_BASE_URL || 'https://api.mail.tm';
const TIMEOUT = Number(process.env.REQUEST_TIMEOUT_MS || 8000);

const http = axios.create({ baseURL: BASE_URL, timeout: TIMEOUT });

function randomToken(length = 12) {
  return crypto.randomBytes(length).toString('hex').slice(0, length);
}

async function getAvailableDomain() {
  const { data } = await http.get('/domains');
  const domains = data['hydra:member'] || data.member || [];
  const active = domains.find((d) => d.isActive !== false);
  if (!active) {
    throw new Error('El proveedor no tiene dominios disponibles en este momento.');
  }
  return active.domain;
}

/**
 * @returns {Promise<{ login: string, domain: string, address: string, token: string }>}
 */
async function generateRandomMailbox() {
  const domain = await getAvailableDomain();
  const login = `tmw${randomToken(10)}`;
  const password = randomToken(16);
  const address = `${login}@${domain}`;

  await http.post('/accounts', { address, password });
  const { data: tokenData } = await http.post('/token', { address, password });
  const token = tokenData.token;

  if (!token) {
    throw new Error('El proveedor no devolvió un token de acceso válido.');
  }

  return { login, domain, address, token };
}

/** Lista mensajes -> [{ id, from, subject, date }] */
async function getMessages(token) {
  const { data } = await http.get('/messages', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const items = data['hydra:member'] || data.member || [];
  return items.map((m) => ({
    id: m.id,
    from: m.from && m.from.address ? m.from.address : 'Remitente desconocido',
    subject: m.subject || '(sin asunto)',
    date: m.createdAt,
  }));
}

/** Contenido completo -> { subject, textBody, htmlBody } */
async function readMessage(token, id) {
  const { data } = await http.get(`/messages/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return {
    subject: data.subject || '',
    textBody: data.text || '',
    htmlBody: Array.isArray(data.html) ? data.html.join(' ') : (data.html || ''),
  };
}

module.exports = { generateRandomMailbox, getMessages, readMessage };
