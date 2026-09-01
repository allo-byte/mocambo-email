/**
 * codeExtractor.js
 * ------------------------------------------------------------------
 * Encuentra códigos de verificación (OTP) y enlaces en el asunto y/o
 * cuerpo de un correo.
 *
 * Estrategia para códigos:
 *  1. Busca primero patrones "con contexto" (precedidos por palabras
 *     como "código", "code", "OTP", "verification"...), que son los
 *     más confiables.
 *  2. Si no hay contexto, busca a ciegas bloques de 8→6→5→4 dígitos.
 *
 * Estrategia para enlaces:
 *  1. Extrae todos los enlaces HTTP/HTTPS del contenido HTML.
 *  2. Filtra enlaces de uso interno (tracking, pixel, etc.).
 *  3. Prioriza enlaces de verificación/activación.
 * ------------------------------------------------------------------
 */

const CONTEXT_WORDS =
  '(?:c[oó]digo|code|otp|verificaci[oó]n|verification|pin|token|clave|passcode|security code|confirmation code)';

const CODE_LENGTHS = [8, 6, 5, 4];

// Patrones para enlaces de verificación/activación
const VERIFICATION_LINK_PATTERNS = [
  /https?:\/\/[^\s"'<>]+(?:verify|verificar|confirm|confirmar|activate|activar|link|enlace)[^\s"'<>]*/gi,
  /https?:\/\/[^\s"'<>]+(?:click|clic)[^\s"'<>]*/gi,
];

// Patrón general para extraer todos los enlaces
const GENERAL_LINK_REGEX = /https?:\/\/[^\s"'<>]+/gi;

// Dominios de tracking/pixel que se deben filtrar
const TRACKING_DOMAINS = [
  'pixel', 'track', 'tracking', 'beacon', 'analytics',
  'metrics', 'stats', 'pixel.png', 'pixel.gif', 'open.',
];

function buildContextRegex(length) {
  return new RegExp(`${CONTEXT_WORDS}[\\s\\S]{0,40}?\\b(\\d{${length}})\\b`, 'i');
}

function buildBlindRegex(length) {
  return new RegExp(`\\b(\\d{${length}})\\b`, 'g');
}

/**
 * Normaliza el texto eliminando HTML y espacios extra.
 */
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
 * Extrae enlaces del contenido HTML, filtrando tracking y priorizando verificación.
 */
function extractLinks(htmlBody = '', textBody = '') {
  const links = [];
  const seen = new Set();

  // Extraer de HTML primero (más confiable)
  const htmlLinks = htmlBody.match(GENERAL_LINK_REGEX) || [];

  // También buscar en texto plano por si hay URLs en texto
  const textLinks = textBody.match(GENERAL_LINK_REGEX) || [];

  const allLinks = [...htmlLinks, ...textLinks];

  for (const link of allLinks) {
    // Limpiar el enlace (quitar caracteres de puntuación al final)
    let cleanLink = link.replace(/[.,;:!?)}\]]+$/, '');

    // Evitar duplicados
    if (seen.has(cleanLink)) continue;
    seen.add(cleanLink);

    // Filtrar enlaces de tracking
    const isTracking = TRACKING_DOMAINS.some(domain =>
      cleanLink.toLowerCase().includes(domain)
    );
    if (isTracking) continue;

    // Determinar si es enlace de verificación
    const isVerification = VERIFICATION_LINK_PATTERNS.some(pattern => {
      pattern.lastIndex = 0;
      return pattern.test(cleanLink);
    });

    links.push({
      url: cleanLink,
      isVerification,
    });
  }

  // Ordenar: verificación primero
  links.sort((a, b) => (b.isVerification ? 1 : 0) - (a.isVerification ? 1 : 0));

  return links;
}

function buildContextRegex(length) {
  return new RegExp(`${CONTEXT_WORDS}[\\s\\S]{0,40}?\\b(\\d{${length}})\\b`, 'i');
}

function buildBlindRegex(length) {
  return new RegExp(`\\b(\\d{${length}})\\b`, 'g');
}

/**
 * @param {Object} email - { subject, textBody, htmlBody }
 * @returns {Object} { found, code, length, source, links }
 */
function extractVerificationCode(email = {}) {
  const subject = normalizeText(email.subject || '');
  const body = normalizeText(email.textBody || email.htmlBody || '');
  const combined = `${subject} ${body}`;

  let codeResult = { found: false, code: null, length: null, source: null };

  for (const length of CODE_LENGTHS) {
    const match = combined.match(buildContextRegex(length));
    if (match) {
      codeResult = { found: true, code: match[1], length: match[1].length, source: 'contexto' };
      break;
    }
  }

  if (!codeResult.found) {
    for (const length of CODE_LENGTHS) {
      const regex = buildBlindRegex(length);
      const match = regex.exec(combined);
      if (match) {
        codeResult = { found: true, code: match[1], length: match[1].length, source: 'sin-contexto' };
        break;
      }
    }
  }

  // Extraer enlaces del correo
  const links = extractLinks(email.htmlBody || '', email.textBody || '');

  return { ...codeResult, links };
}

module.exports = { extractVerificationCode, extractLinks, normalizeText };
