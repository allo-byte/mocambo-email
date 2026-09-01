/**
 * tempmail.js
 * ------------------------------------------------------------------
 * Lógica del módulo "Correo Temporal". Vive en su propio archivo,
 * separado de linknotes.js, para no tocar ni depender de esa lógica.
 * Ambos módulos conviven en la misma página sin interferir entre sí.
 * ------------------------------------------------------------------
 */
(() => {
  'use strict';

  const el = {
    dot: document.getElementById('mailDot'),
    address: document.getElementById('mailAddress'),
    copyEmailBtn: document.getElementById('mailCopyBtn'),
    newEmailBtn: document.getElementById('mailNewBtn'),
    codeBox: document.getElementById('codeBox'),
    codeValue: document.getElementById('codeValue'),
    codeCaption: document.getElementById('codeCaption'),
    copyCodeBtn: document.getElementById('mailCopyCodeBtn'),
    linksBox: document.getElementById('linksBox'),
    linksList: document.getElementById('linksList'),
    historyBox: document.getElementById('historyBox'),
    historyList: document.getElementById('historyList'),
    list: document.getElementById('mailList'),
    emptyMsg: document.getElementById('mailEmpty'),
    status: document.getElementById('mailStatus'),
    itemTemplate: document.getElementById('mailItemTemplate'),
  };

  const state = {
    pollIntervalMs: 2000,
    mailbox: null,
    knownIds: new Set(),
    newestId: null,
    timer: null,
    currentCode: null,
  };

  // ---------- UI helpers ----------
  function setStatus(msg, kind) {
    el.status.textContent = msg || '';
    el.status.classList.remove('ok', 'err');
    if (kind) el.status.classList.add(kind);
    if (msg) {
      setTimeout(() => { if (el.status.textContent === msg) el.status.textContent = ''; }, 2500);
    }
  }

  function setConnection(connected) {
    el.dot.classList.toggle('live', connected);
    el.dot.classList.toggle('offline', !connected);
  }

  function setCodeState(stateName, value, caption) {
    el.codeBox.dataset.state = stateName;
    el.codeValue.textContent = value;
    el.codeCaption.textContent = caption;
    el.copyCodeBtn.disabled = stateName !== 'found';
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(okMsg, 'ok');
    } catch (e) {
      setStatus('No se pudo copiar.', 'err');
    }
  }

  function formatDate(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString('es-PA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  }

  // ---------- API ----------
  async function apiFetch(path, options = {}) {
    const res = await fetch(path, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Error HTTP ${res.status}`);
    }
    return data;
  }

  async function loadConfig() {
    try {
      const cfg = await apiFetch('/api/config');
      state.pollIntervalMs = cfg.pollIntervalMs || 2000;
    } catch (e) { /* usa el valor por defecto */ }
  }

  // ---------- Render ----------
  function applyMailbox(mailbox) {
    state.mailbox = mailbox;
    el.address.textContent = mailbox.address;
    el.address.classList.remove('placeholder');
    el.copyEmailBtn.disabled = false;
  }

  function resetInboxState() {
    state.knownIds.clear();
    state.newestId = null;
    state.currentCode = null;
    el.list.innerHTML = '';
    el.emptyMsg.style.display = 'block';
    setCodeState('waiting', '------', 'Esperando correo…');
  }

  function renderInbox(messages) {
    el.list.innerHTML = '';
    el.emptyMsg.style.display = messages.length ? 'none' : 'block';

    messages.forEach((msg, idx) => {
      const node = el.itemTemplate.content.cloneNode(true);
      const item = node.querySelector('.item');
      node.querySelector('.sender').textContent = msg.from || 'Remitente desconocido';
      node.querySelector('.title').textContent = msg.subject || '(sin asunto)';
      node.querySelector('.date').textContent = formatDate(msg.date);

      if (idx === 0) {
        item.classList.add('mail-newest');
        if (msg.id === state.newestId && state._flash) item.classList.add('mail-flash');
      }
      el.list.appendChild(node);
    });
  }

  function applyCodeResult(codeResult) {
    if (codeResult && codeResult.found) {
      state.currentCode = codeResult.code;
      setCodeState('found', codeResult.code, `Código de ${codeResult.length} dígitos encontrado.`);
      setStatus('Nuevo correo recibido — código detectado.', 'ok');
    } else {
      state.currentCode = null;
      setCodeState('not-found', '------', 'No se encontró código.');
      setStatus('Nuevo correo recibido — sin código reconocible.', 'err');
    }

    // Renderizar enlaces
    renderLinks(codeResult && codeResult.links ? codeResult.links : []);
  }

  function renderLinks(links) {
    el.linksList.innerHTML = '';

    if (!links || links.length === 0) {
      el.linksBox.style.display = 'none';
      return;
    }

    el.linksBox.style.display = 'flex';

    links.forEach((link) => {
      const li = document.createElement('li');
      li.className = 'link-item' + (link.isVerification ? ' verification' : '');

      const info = document.createElement('div');
      info.className = 'link-info';

      const urlSpan = document.createElement('span');
      urlSpan.className = 'link-url';
      urlSpan.textContent = link.url;
      urlSpan.title = link.url;

      info.appendChild(urlSpan);

      if (link.isVerification) {
        const badge = document.createElement('span');
        badge.className = 'link-badge';
        badge.textContent = 'Verificación';
        info.appendChild(badge);
      }

      const openBtn = document.createElement('button');
      openBtn.className = 'open-link-btn';
      openBtn.textContent = 'Abrir';
      openBtn.addEventListener('click', () => {
        window.open(link.url, '_blank', 'noopener,noreferrer');
      });

      li.appendChild(info);
      li.appendChild(openBtn);
      el.linksList.appendChild(li);
    });
  }

  function formatTimeAgo(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    const diff = Date.now() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'ahora';
    if (mins < 60) return `hace ${mins}m`;
    const hrs = Math.floor(mins / 60);
    return `hace ${hrs}h`;
  }

  async function loadHistory() {
    try {
      const { history } = await apiFetch('/api/mailbox/history');
      renderHistory(history || []);
    } catch (e) { /* ignorar */ }
  }

  function renderHistory(history) {
    el.historyList.innerHTML = '';

    if (!history || history.length === 0) {
      el.historyBox.style.display = 'none';
      return;
    }

    el.historyBox.style.display = 'flex';

    history.forEach((entry) => {
      const li = document.createElement('li');
      li.className = 'history-item';

      const info = document.createElement('div');
      info.className = 'history-info';

      const addressSpan = document.createElement('span');
      addressSpan.className = 'history-address';
      addressSpan.textContent = entry.address;
      addressSpan.title = entry.address;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'history-time';
      timeSpan.textContent = formatTimeAgo(entry.createdAt);

      info.appendChild(addressSpan);
      info.appendChild(timeSpan);

      const copyBtn = document.createElement('button');
      copyBtn.className = 'open-link-btn';
      copyBtn.textContent = 'Copiar';
      copyBtn.addEventListener('click', () => {
        copyText(entry.address, 'Correo copiado ✓');
      });

      const reactivateBtn = document.createElement('button');
      reactivateBtn.className = 'open-link-btn';
      reactivateBtn.style.background = 'var(--ok)';
      reactivateBtn.textContent = 'Usar';
      reactivateBtn.addEventListener('click', () => reactivateEmail(entry.address));

      li.appendChild(info);
      li.appendChild(copyBtn);
      li.appendChild(reactivateBtn);
      el.historyList.appendChild(li);
    });
  }

  async function reactivateEmail(address) {
    try {
      const data = await apiFetch('/api/mailbox/reactivate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      applyMailbox(data.mailbox);
      resetInboxState();
      loadHistory();
      setStatus('Correo reactivado ✓', 'ok');
      startPolling();
    } catch (err) {
      setStatus(`Error: ${err.message}`, 'err');
    }
  }

  // ---------- Acciones ----------
  async function requestNewMailbox() {
    el.newEmailBtn.disabled = true;
    el.newEmailBtn.textContent = 'Generando…';
    setStatus('Generando correo temporal…', null);
    try {
      const data = await apiFetch('/api/mailbox/new', { method: 'POST' });
      applyMailbox(data.mailbox);
      resetInboxState();
      loadHistory();
      setStatus('Correo generado ✓', 'ok');
      startPolling();
    } catch (err) {
      setStatus(`Error: ${err.message}`, 'err');
    } finally {
      el.newEmailBtn.disabled = false;
      el.newEmailBtn.textContent = '+ Generar nuevo correo';
    }
  }

  async function pollOnce() {
    if (!state.mailbox) return;
    try {
      const { messages } = await apiFetch('/api/mailbox/messages');
      setConnection(true);

      const newest = messages[0];
      const isFirstLoad = state.knownIds.size === 0 && messages.length > 0;
      const hasNewMessage = newest && !state.knownIds.has(newest.id);

      messages.forEach((m) => state.knownIds.add(m.id));
      state._flash = hasNewMessage && !isFirstLoad;
      state.newestId = newest ? newest.id : null;
      renderInbox(messages);

      if (hasNewMessage || (isFirstLoad && newest)) {
        try {
          const detail = await apiFetch(`/api/mailbox/message/${encodeURIComponent(newest.id)}`);
          applyCodeResult(detail.code);
        } catch (err) {
          setStatus(`No se pudo leer el mensaje: ${err.message}`, 'err');
        }
      }
    } catch (err) {
      setConnection(false);
      setStatus(`Fallo de conexión: ${err.message}`, 'err');
    }
  }

  function startPolling() {
    stopPolling();
    setConnection(true);
    pollOnce();
    state.timer = setInterval(pollOnce, state.pollIntervalMs);
  }

  function stopPolling() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  // ---------- Eventos ----------
  el.newEmailBtn.addEventListener('click', requestNewMailbox);

  el.copyEmailBtn.addEventListener('click', () => {
    if (state.mailbox) copyText(state.mailbox.address, 'Correo copiado ✓');
  });

  el.copyCodeBtn.addEventListener('click', () => {
    if (state.currentCode) copyText(state.currentCode, 'Código copiado ✓');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPolling();
    else if (state.mailbox) startPolling();
  });

  // ---------- Arranque ----------
  async function init() {
    setCodeState('waiting', '------', 'Esperando correo…');
    await loadConfig();
    loadHistory();

    try {
      const { mailbox } = await apiFetch('/api/mailbox/current');
      if (mailbox) {
        applyMailbox(mailbox);
        startPolling();
        return;
      }
    } catch (e) { /* no había casilla activa */ }

    setStatus('Genera tu primer correo temporal.', null);
  }

  init();
})();
