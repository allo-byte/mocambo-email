// Los enlaces se guardan en el navegador de cada quien (localStorage) —
// como cada persona los ve solo en su propio navegador, tú y tu amigo
// tienen listas completamente separadas aunque usen la misma página.
const STORAGE_KEY = 'linknotes:links';

function loadLinks(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  }catch(e){ return []; }
}
function saveLinks(){
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(links)); }catch(e){}
}

let links = loadLinks();

const listEl = document.getElementById('list');
const emptyMsg = document.getElementById('emptyMsg');
const titleInput = document.getElementById('titleInput');
const urlInput = document.getElementById('urlInput');
const addBtn = document.getElementById('addBtn');
const pipBtn = document.getElementById('pipBtn');
const statusEl = document.getElementById('status');
const itemTemplate = document.getElementById('itemTemplate');

function setStatus(msg, kind){
  statusEl.textContent = msg || '';
  statusEl.classList.remove('ok','err');
  if(kind) statusEl.classList.add(kind);
  if(msg){ setTimeout(() => { if(statusEl.textContent === msg) statusEl.textContent=''; }, 2500); }
}

function normalizeUrl(u){
  u = u.trim();
  if(!u) return '';
  if(!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}

function render(){
  listEl.innerHTML = '';
  emptyMsg.style.display = links.length ? 'none' : 'block';
  links.forEach((link, idx) => {
    const node = itemTemplate.content.cloneNode(true);
    node.querySelector('.title').textContent = link.title || link.url;
    node.querySelector('.url').textContent = link.url;
    node.querySelector('.openBtn').addEventListener('click', () => {
      window.open(link.url, '_blank', 'noopener');
      setStatus('Abierto en una pestaña nueva.', 'ok');
    });
    node.querySelector('.copyBtn').addEventListener('click', async () => {
      try{ await navigator.clipboard.writeText(link.url); setStatus('Enlace copiado ✓', 'ok'); }
      catch(e){ setStatus('No se pudo copiar.', 'err'); }
    });
    node.querySelector('.delBtn').addEventListener('click', () => {
      links.splice(idx, 1);
      saveLinks();
      render();
    });
    listEl.appendChild(node);
  });
}

addBtn.addEventListener('click', () => {
  const url = normalizeUrl(urlInput.value);
  if(!url){ setStatus('Escribe un enlace primero.', 'err'); return; }
  const title = titleInput.value.trim() || url.replace(/^https?:\/\//,'').split('/')[0];
  links.unshift({ title, url });
  saveLinks();
  titleInput.value = ''; urlInput.value = '';
  render();
  setStatus('Enlace guardado ✓', 'ok');
});
urlInput.addEventListener('keydown', (e) => { if(e.key === 'Enter') addBtn.click(); });

// ── Picture-in-Picture: mueve el panel a una ventanita flotante siempre-arriba ──
pipBtn.addEventListener('click', async () => {
  if(!('documentPictureInPicture' in window)){
    setStatus('Tu navegador no soporta Picture-in-Picture (usa Chrome o Edge recientes).', 'err');
    return;
  }
  try{
    const pipWindow = await documentPictureInPicture.requestWindow({ width: 360, height: 480 });

    // Copiamos los estilos actuales a la ventana flotante
    [...document.styleSheets].forEach(sheet => {
      try{
        const css = [...sheet.cssRules].map(r => r.cssText).join('\n');
        const style = pipWindow.document.createElement('style');
        style.textContent = css;
        pipWindow.document.head.appendChild(style);
      }catch(e){}
    });
    pipWindow.document.body.style.background = 'var(--bg)';
    pipWindow.document.body.style.margin = '0';
    pipWindow.document.body.style.padding = '12px';

    const appEl = document.getElementById('app');
    pipWindow.document.body.appendChild(appEl);
    pipBtn.disabled = true;
    setStatus('Ventana flotante abierta — se queda arriba de todo.', 'ok');

    pipWindow.addEventListener('pagehide', () => {
      document.body.insertBefore(appEl, document.getElementById('itemTemplate'));
      pipBtn.disabled = false;
      setStatus('Ventana flotante cerrada.', null);
    });
  }catch(e){
    setStatus('No se pudo abrir la ventana flotante: ' + e.message, 'err');
  }
});

render();
