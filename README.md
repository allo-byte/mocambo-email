# Link Notes + Correo Temporal

Tu app original **Link Notes** (guardar enlaces, abrir en ventana flotante
Picture-in-Picture) ahora vive junto a un nuevo módulo **Correo Temporal**
en la misma página, mismo diseño, mismo servidor.

- **Frontend:** HTML + CSS + JavaScript vanilla. El módulo original
  (`js/linknotes.js`) no fue modificado en absoluto; el nuevo módulo
  (`js/tempmail.js`) vive en su propio archivo y no interfiere con él.
- **Backend:** Node.js + Express. Proxy seguro hacia la API del
  proveedor de correo temporal — el token nunca llega al navegador.
- **Proveedor:** [mail.tm](https://docs.mail.tm) (API pública activa).

## Estructura del proyecto

```
temp-mail-linknotes/
├── backend/
│   ├── server.js                     # Sirve el frontend único + la API
│   ├── routes/mailbox.js             # Endpoints /api/mailbox/...
│   ├── services/tempMailProvider.js  # Adaptador de mail.tm
│   ├── utils/codeExtractor.js        # Regex para detectar códigos OTP
│   └── package.json
├── frontend/
│   ├── index.html                    # Link Notes + módulo Correo Temporal
│   ├── css/style.css                 # Estilos originales + estilos del nuevo módulo
│   └── js/
│       ├── linknotes.js              # Lógica original, SIN CAMBIOS
│       └── tempmail.js               # Lógica del nuevo módulo, independiente
├── config/
│   └── .env.example
├── start.sh / start.bat              # Arranque en un solo comando
├── package.json
└── README.md
```

## Ejecución — un solo paso

**Mac / Linux:**
```bash
cd temp-mail-linknotes
./start.sh
```

**Windows:**
```powershell
cd temp-mail-linknotes
.\start.bat
```
(o doble clic en `start.bat` desde el Explorador)

Cualquiera de las dos opciones crea `config/.env` si no existe, instala
dependencias la primera vez, y levanta el servidor. Abre
`http://localhost:3000`.

## Qué se mantuvo intacto de tu app original

- El diseño (colores, tipografía, radios, espaciados) — mismos tokens
  CSS (`--bg`, `--panel`, `--pink`, etc.), reutilizados también en el
  módulo nuevo.
- Guardar/copiar/abrir/borrar enlaces (localStorage).
- El botón de ventana flotante (Picture-in-Picture) sigue moviendo
  únicamente el panel `#app` (Link Notes) — el módulo de correo
  temporal se queda en la página principal, no se mueve con él, para
  no tocar ese comportamiento.
- Ningún selector, id o función de `linknotes.js` fue renombrado ni
  alterado.

## Qué hace el módulo nuevo (Correo Temporal)

- Muestra la dirección del correo temporal generado.
- Botón para copiarla.
- Botón para generar una casilla nueva.
- Consulta la bandeja cada 2 segundos (configurable en `config/.env`
  vía `POLL_INTERVAL_MS`) y se pausa si la pestaña pierde el foco.
- Lista los mensajes (remitente, asunto, fecha), resaltando el más
  reciente.
- Al llegar un mensaje nuevo, lee su contenido y extrae automáticamente
  códigos de 4, 5, 6 u 8 dígitos con expresiones regulares (primero
  busca con contexto — "código", "OTP", "verification"... — y si no
  encuentra nada, busca a ciegas).
- Muestra el código en un cuadro destacado con botón de copiar.
- Indicador de conexión (punto verde/rojo) y mensajes de estado ante
  errores de red, con reintentos automáticos en el backend.

## Cambiar de proveedor de correo temporal

Toda la lógica específica vive en `backend/services/tempMailProvider.js`.
Cambia `PROVIDER_BASE_URL` en `config/.env` y reescribe las tres
funciones (`generateRandomMailbox`, `getMessages`, `readMessage`) para
que hablen el formato del nuevo proveedor — el resto de la app no
necesita tocarse.
