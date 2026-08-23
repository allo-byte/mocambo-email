/**
 * freesms.js
 * ------------------------------------------------------------------
 * Lógica del módulo "Números Temporales (SMS)". Usa la API pública
 * de OnlineSIM (https://onlinesim.io/api/getFreeList) para obtener
 * números de teléfono temporales gratuitos y los SMS recibidos.
 * Vive en su propio archivo, sin interferir con otros módulos.
 * ------------------------------------------------------------------
 */
(() => {
  'use strict';

  const API_BASE = 'https://onlinesim.io/api';

  const FLAGS = {
    1:'🇺🇸', 7:'🇷🇺', 44:'🇬🇧', 49:'🇩🇪', 33:'🇫🇷', 34:'🇪🇸',
    52:'🇲🇽', 54:'🇦🇷', 57:'🇨🇴', 56:'🇨🇱', 39:'🇮🇹', 31:'🇳🇱',
    46:'🇸🇪', 47:'🇳🇴', 48:'🇵🇱', 358:'🇫🇮', 359:'🇧🇬', 36:'🇭🇺',
    371:'🇱🇻', 374:'🇦🇲', 381:'🇷🇸', 385:'🇭🇷', 389:'🇲🇰', 41:'🇨🇭',
    421:'🇸🇰', 43:'🇦🇹', 351:'🇵🇹', 353:'🇮🇪', 352:'🇱🇺'
  };

  const el = {
    dot: document.getElementById('smsDot'),
    countryTabs: document.getElementById('smsCountryTabs'),
    numbersGrid: document.getElementById('smsNumbersGrid'),
    selectedInfo: document.getElementById('smsSelectedInfo'),
    selectedNumber: document.getElementById('smsSelectedNumber'),
    codeBox: document.getElementById('smsCodeBox'),
    codeValue: document.getElementById('smsCodeValue'),
    codeCaption: document.getElementById('smsCodeCaption'),
    copyCodeBtn: document.getElementById('smsCopyCodeBtn'),
    list: document.getElementById('smsList'),
    emptyMsg: document.getElementById('smsEmpty'),
    status: document.getElementById('smsStatus'),
    refreshBtn: document.getElementById('smsRefreshBtn'),
    autoRefresh: document.getElementById('smsAutoRefresh'),
    itemTemplate: document.getElementById('smsItemTemplate'),
  };

  const state = {
    currentCountry: null,
    currentNumber: null,
    refreshIntervalMs: 30000,
    refreshTimer: null,
    lastCode: null,
  };

  // ---------- UI helpers ----------
  function setStatus(msg, kind) {
    el.status.textContent = msg || '';
    el.status.classList.remove('ok', 'err');
    if (kind) el.status.classList.add(kind);
    if (msg) {
      setTimeout(() => { if (el.status.textContent === msg) el.status.textContent = ''; }, 3000);
    }
  }

  function setConnection(connected) {
    el.dot.classList.toggle('live', connected);
    el.dot.classList.toggle('offline', !connected);
  }

  function escapeHtml(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(okMsg, 'ok');
    } catch (e) {
      setStatus('No se pudo copiar.', 'err');
    }
  }

  function extractCode(text) {
    if (!text) return null;
    const patterns = [
      /(?:c[oó]digo|code|otp|verificaci[oó]n|verification|pin|token|clave)[\s\S]{0,40}?\b(\d{4,8})\b/i,
      /\b(\d{6})\b/,
      /\b(\d{5})\b/,
      /\b(\d{4})\b/,
    ];
    for (const p of patterns) {
      const m = text.match(p);
      if (m) return m[1];
    }
    return null;
  }

  // ---------- API ----------
  async function apiFetch(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // ---------- Countries ----------
  async function loadCountries() {
    try {
      const data = await apiFetch(`${API_BASE}/getFreeList?lang=es`);
      if (data.countries && data.countries.length > 0) {
        renderCountryTabs(data.countries);
        const def = data.countries.find(c => c.country === 1) || data.countries[0];
        selectCountry(def.country);
      } else {
        el.countryTabs.innerHTML = '<div class="empty">No hay países disponibles</div>';
      }
    } catch (e) {
      setStatus('Error cargando países: ' + e.message, 'err');
    }
  }

  function renderCountryTabs(countries) {
    el.countryTabs.innerHTML = countries.map(c => {
      const flag = FLAGS[c.country] || '🌍';
      return `<button class="sms-country-btn" data-country="${c.country}">${flag} ${c.country_text}</button>`;
    }).join('');

    el.countryTabs.querySelectorAll('.sms-country-btn').forEach(btn => {
      btn.addEventListener('click', () => selectCountry(parseInt(btn.dataset.country)));
    });
  }

  function selectCountry(country) {
    state.currentCountry = country;
    state.currentNumber = null;

    document.querySelectorAll('.sms-country-btn').forEach(b => b.classList.remove('active'));
    const active = el.countryTabs.querySelector(`[data-country="${country}"]`);
    if (active) active.classList.add('active');

    el.selectedInfo.style.display = 'none';
    el.emptyMsg.style.display = 'block';
    el.list.innerHTML = '';
    setCodeState('waiting', '------', 'Selecciona un número…');
    el.refreshBtn.disabled = true;

    loadNumbers(country);
  }

  // ---------- Numbers ----------
  async function loadNumbers(country) {
    el.numbersGrid.innerHTML = '<div class="empty">Cargando números…</div>';
    try {
      const data = await apiFetch(`${API_BASE}/getFreeList?country=${country}&lang=es`);
      if (data.numbers && Object.keys(data.numbers).length > 0) {
        renderNumbers(data.numbers, data.messages);
        const firstNum = Object.keys(data.numbers)[0];
        selectNumber(firstNum, data.messages);
      } else {
        el.numbersGrid.innerHTML = '<div class="empty">No hay números disponibles para este país</div>';
      }
    } catch (e) {
      el.numbersGrid.innerHTML = '<div class="empty">Error al cargar números</div>';
      setStatus('Error: ' + e.message, 'err');
    }
  }

  function renderNumbers(numbers, messages) {
    const entries = Object.entries(numbers);
    el.numbersGrid.innerHTML = entries.map(([num, info]) => {
      const smsCount = messages?.data?.filter(m => String(m.my_number) === num).length || 0;
      return `
        <div class="sms-number-card" data-number="${num}">
          <div class="sms-num-phone">${info.full_number || '+' + info.country + num}</div>
          <div class="sms-num-meta">
            <span>${info.data_humans || ''}</span>
            <span class="sms-num-count">${smsCount} SMS</span>
          </div>
        </div>`;
    }).join('');

    el.numbersGrid.querySelectorAll('.sms-number-card').forEach(card => {
      card.addEventListener('click', () => selectNumber(card.dataset.number));
    });
  }

  function selectNumber(number, messages) {
    state.currentNumber = number;

    document.querySelectorAll('.sms-number-card').forEach(c => c.classList.remove('active'));
    const card = el.numbersGrid.querySelector(`[data-number="${number}"]`);
    if (card) card.classList.add('active');

    el.selectedInfo.style.display = 'flex';
    el.selectedNumber.textContent = number;
    el.refreshBtn.disabled = false;
    setCodeState('waiting', '------', 'Esperando SMS…');

    if (messages?.data) {
      const msgs = messages.data.filter(m => String(m.my_number) === number);
      renderMessages(msgs);
    } else {
      loadSMS(number);
    }
  }

  // ---------- SMS ----------
  async function loadSMS(number) {
    el.list.innerHTML = '';
    el.emptyMsg.style.display = 'block';
    try {
      const data = await apiFetch(`${API_BASE}/getFreeList?country=${state.currentCountry}&number=${number}&lang=es`);
      if (data.messages?.data) {
        renderMessages(data.messages.data);
      } else {
        el.emptyMsg.style.display = 'block';
      }
    } catch (e) {
      setStatus('Error cargando SMS: ' + e.message, 'err');
    }
  }

  function renderMessages(messages) {
    el.list.innerHTML = '';
    el.emptyMsg.style.display = messages.length ? 'none' : 'block';

    messages.forEach((msg, idx) => {
      const node = el.itemTemplate.content.cloneNode(true);
      const text = msg.text || msg.message || '(vacío)';
      node.querySelector('.sender').textContent = msg.in_number || 'Desconocido';
      node.querySelector('.sms-msg-text').textContent = text;
      node.querySelector('.date').textContent = msg.data_humans || '';

      if (idx === 0) {
        node.querySelector('.item').classList.add('mail-newest');
        const code = msg.code || extractCode(text);
        if (code) {
          setCodeState('found', code, `Código detectado`);
          state.lastCode = code;
        }
      }
      el.list.appendChild(node);
    });
  }

  function setCodeState(stateName, value, caption) {
    el.codeBox.dataset.state = stateName;
    el.codeValue.textContent = value;
    el.codeCaption.textContent = caption;
    el.copyCodeBtn.disabled = stateName !== 'found';
  }

  // ---------- Refresh ----------
  function startAutoRefresh() {
    stopAutoRefresh();
    if (!el.autoRefresh.checked) return;
    state.refreshTimer = setInterval(() => {
      if (state.currentNumber) loadSMS(state.currentNumber);
    }, state.refreshIntervalMs);
  }

  function stopAutoRefresh() {
    if (state.refreshTimer) { clearInterval(state.refreshTimer); state.refreshTimer = null; }
  }

  // ---------- Events ----------
  el.refreshBtn.addEventListener('click', () => {
    if (state.currentNumber) {
      loadSMS(state.currentNumber);
      setStatus('Actualizado ✓', 'ok');
    }
  });

  el.autoRefresh.addEventListener('change', () => {
    if (el.autoRefresh.checked) startAutoRefresh();
    else stopAutoRefresh();
  });

  el.copyCodeBtn.addEventListener('click', () => {
    if (state.lastCode) copyText(state.lastCode, 'Código copiado ✓');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAutoRefresh();
    else if (state.currentNumber) startAutoRefresh();
  });

  // ---------- Init ----------
  setCodeState('waiting', '------', 'Selecciona un número…');
  loadCountries();
})();
