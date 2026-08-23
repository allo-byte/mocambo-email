/**
 * codeExtractor.js
 * ------------------------------------------------------------------
 * Encuentra códigos de verificación (OTP) en el asunto y/o cuerpo de
 * un correo.
 *
 * Estrategia:
 *  1. Busca primero patrones "con contexto" (precedidos por palabras
 *     como "código", "code", "OTP", "verification"...), que son los
 *     más confiables.
 *  2. Si no hay contexto, busca a ciegas bloques de 8→6→5→4 dígitos.
 * ------------------------------------------------------------------
 */

const CONTEXT_WORDS =
  '(?:c[oó]digo|code|otp|verificaci[oó]n|verification|pin|token|clave|passcode|security code|confirmation code)';

const CODE_LENGTHS = [8, 6, 5, 4];

function buildContextRegex(length) {
  return new RegExp(`${CONTEXT_WORDS}[\\s\\S]{0,40}?\\b(\\d{${length}})\\b`, 'i');
}

function buildBlindRegex(length) {
  return new RegExp(`\\b(\\d{${length}})\\b`, 'g');
}

function normalizeText(rawText = '') {
  return rawText
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {Object} email - { subject, textBody, htmlBody }
 * @returns {Object} { found, code, length, source }
 */
function extractVerificationCode(email = {}) {
  const subject = normalizeText(email.subject || '');
  const body = normalizeText(email.textBody || email.htmlBody || '');
  const combined = `${subject} ${body}`;

  for (const length of CODE_LENGTHS) {
    const match = combined.match(buildContextRegex(length));
    if (match) {
      return { found: true, code: match[1], length: match[1].length, source: 'contexto' };
    }
  }

  for (const length of CODE_LENGTHS) {
    const regex = buildBlindRegex(length);
    const match = regex.exec(combined);
    if (match) {
      return { found: true, code: match[1], length: match[1].length, source: 'sin-contexto' };
    }
  }

  return { found: false, code: null, length: null, source: null };
}

module.exports = { extractVerificationCode, normalizeText };
