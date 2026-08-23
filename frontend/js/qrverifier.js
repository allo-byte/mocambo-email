/**
 * qrverifier.js
 * ------------------------------------------------------------------
 * Lógica del módulo "Verificador QR". Lee códigos QR desde la cámara
 * o desde una imagen subida. Usa la librería jsQR (CDN) para
 * decodificar. Historial de escaneos guardado en localStorage.
 * ------------------------------------------------------------------
 */
(() => {
  'use strict';

  if (typeof jsQR === 'undefined') {
    console.error('jsQR no se cargó desde el CDN.');
    return;
  }

  const HISTORY_KEY = 'qrverifier:history';
  const el = {
    dot: document.getElementById('qrDot'),
    modeCamera: document.getElementById('qrModeCamera'),
    modeUpload: document.getElementById('qrModeUpload'),
    cameraView: document.getElementById('qrCameraView'),
    uploadView: document.getElementById('qrUploadView'),
    video: document.getElementById('qrVideo'),
    canvas: document.getElementById('qrCanvas'),
    dropzone: document.getElementById('qrDropzone'),
    fileInput: document.getElementById('qrFileInput'),
    preview: document.getElementById('qrPreview'),
    resultBox: document.getElementById('qrResultBox'),
    resultValue: document.getElementById('qrResultValue'),
    copyBtn: document.getElementById('qrCopyBtn'),
    openBtn: document.getElementById('qrOpenBtn'),
    clearBtn: document.getElementById('qrClearBtn'),
    history: document.getElementById('qrHistory'),
    emptyMsg: document.getElementById('qrEmpty'),
    status: document.getElementById('qrStatus'),
  };

  const state = {
    mode: 'camera',
    stream: null,
    scanInterval: null,
    lastResult: null,
    history: loadHistory(),
  };

  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
    } catch { return []; }
  }

  function saveHistory() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history)); } catch {}
  }

  // ---------- UI helpers ----------
  function setStatus(msg, kind) {
    el.status.textContent = msg || '';
    el.status.classList.remove('ok', 'err');
    if (kind) el.status.classList.add(kind);
    if (msg) {
      setTimeout(() => { if (el.status.textContent === msg) el.status.textContent = ''; }, 3000);
    }
  }

  function setCameraStatus(active) {
    el.dot.classList.toggle('live', active);
    el.dot.classList.toggle('offline', !active);
  }

  function isUrl(text) {
    try { new URL(text); return true; } catch { return false; }
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); setStatus('Copiado ✓', 'ok'); }
    catch { setStatus('No se pudo copiar.', 'err'); }
  }

  function setResult(value) {
    state.lastResult = value;
    el.resultBox.dataset.state = 'found';
    el.resultValue.textContent = value;
    el.copyBtn.disabled = false;
    el.openBtn.disabled = !isUrl(value);
    el.clearBtn.disabled = false;

    // Agregar al historial
    const exists = state.history.find(h => h.value === value);
    if (!exists) {
      state.history.unshift({ value, time: new Date().toLocaleString('es-PA') });
      if (state.history.length > 50) state.history.pop();
      saveHistory();
      renderHistory();
    }
  }

  function clearResult() {
    state.lastResult = null;
    el.resultBox.dataset.state = 'waiting';
    el.resultValue.textContent = 'Esperando escaneo…';
    el.copyBtn.disabled = true;
    el.openBtn.disabled = true;
    el.clearBtn.disabled = true;
  }

  // ---------- History ----------
  function renderHistory() {
    el.history.innerHTML = '';
    el.emptyMsg.style.display = state.history.length ? 'none' : 'block';

    state.history.forEach((item, idx) => {
      const li = document.createElement('li');
      li.className = 'item';
      li.innerHTML = `
        <div class="info">
          <div class="title" style="font-size:12px; font-family:var(--mono); word-break:break-all;">${escapeHtml(item.value)}</div>
          <div class="url">${item.time}</div>
        </div>
        <button class="icon" title="Copiar" data-copy="${idx}">⧉</button>
        <button class="icon" title="Borrar" data-del="${idx}">✕</button>
      `;
      li.querySelector('[data-copy]').addEventListener('click', () => copyText(item.value));
      li.querySelector('[data-del]').addEventListener('click', () => {
        state.history.splice(idx, 1);
        saveHistory();
        renderHistory();
      });
      el.history.appendChild(li);
    });
  }

  function escapeHtml(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
  }

  // ---------- Camera ----------
  async function startCamera() {
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
      });
      el.video.srcObject = state.stream;
      await el.video.play();
      setCameraStatus(true);
      scanLoop();
    } catch (err) {
      setCameraStatus(false);
      setStatus('No se pudo acceder a la cámara: ' + err.message, 'err');
    }
  }

  function stopCamera() {
    if (state.scanInterval) { clearInterval(state.scanInterval); state.scanInterval = null; }
    if (state.stream) {
      state.stream.getTracks().forEach(t => t.stop());
      state.stream = null;
    }
    el.video.srcObject = null;
    setCameraStatus(false);
  }

  function scanLoop() {
    if (state.scanInterval) clearInterval(state.scanInterval);
    state.scanInterval = setInterval(() => {
      if (el.video.readyState !== el.video.HAVE_ENOUGH_DATA) return;
      const ctx = el.canvas.getContext('2d', { willReadFrequently: true });
      el.canvas.width = el.video.videoWidth;
      el.canvas.height = el.video.videoHeight;
      ctx.drawImage(el.video, 0, 0, el.canvas.width, el.canvas.height);
      const imageData = ctx.getImageData(0, 0, el.canvas.width, el.canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        setResult(code.data);
      }
    }, 300);
  }

  // ---------- Upload ----------
  function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      setStatus('Selecciona una imagen válida.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      el.preview.src = e.target.result;
      el.preview.style.display = 'block';
      el.dropzone.style.display = 'none';

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const max = 800;
        let w = img.width, h = img.height;
        if (w > max || h > max) {
          const ratio = Math.min(max / w, max / h);
          w *= ratio; h *= ratio;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
        if (code && code.data) {
          setResult(code.data);
          setStatus('Código QR detectado ✓', 'ok');
        } else {
          setStatus('No se detectó ningún código QR en la imagen.', 'err');
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ---------- Mode switching ----------
  function setMode(mode) {
    state.mode = mode;
    el.modeCamera.classList.toggle('active', mode === 'camera');
    el.modeUpload.classList.toggle('active', mode === 'upload');

    if (mode === 'camera') {
      el.cameraView.style.display = '';
      el.uploadView.style.display = 'none';
      el.preview.style.display = 'none';
      el.dropzone.style.display = '';
      startCamera();
    } else {
      stopCamera();
      el.cameraView.style.display = 'none';
      el.uploadView.style.display = '';
    }
  }

  // ---------- Events ----------
  el.modeCamera.addEventListener('click', () => setMode('camera'));
  el.modeUpload.addEventListener('click', () => setMode('upload'));

  el.fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));

  el.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); el.dropzone.classList.add('qr-dropzone-hover'); });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('qr-dropzone-hover'));
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('qr-dropzone-hover');
    handleFile(e.dataTransfer.files[0]);
  });

  el.copyBtn.addEventListener('click', () => { if (state.lastResult) copyText(state.lastResult); });
  el.openBtn.addEventListener('click', () => {
    if (state.lastResult && isUrl(state.lastResult)) window.open(state.lastResult, '_blank');
  });
  el.clearBtn.addEventListener('click', () => {
    clearResult();
    el.preview.style.display = 'none';
    el.dropzone.style.display = '';
    el.fileInput.value = '';
  });

  document.addEventListener('visibilitychange', () => {
    if (state.mode !== 'camera') return;
    if (document.hidden) stopCamera();
    else startCamera();
  });

  // ---------- Init ----------
  clearResult();
  renderHistory();
  setMode('camera');
})();
