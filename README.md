# CorePlayBlox

Plataforma web multijugador inspirada en Roblox, 100% original. Frontend en HTML, CSS y JavaScript; backend en Node.js con WebSockets (Socket.io). Sin tokens, sin APIs externas, sin autenticación de terceros.

## Requisitos

- Node.js (v14 o superior)
- npm

## Instalación y ejecución

```bash
npm install
npm start
```

Abre en el navegador: **http://localhost:3000**

## Estructura del proyecto

```
CorePlayBlox/
├── package.json       # Dependencias y script npm start
├── server.js          # Servidor Express + Socket.io, sistema global, sesiones, chat, juego
├── data/              # Creado automáticamente: users.json (cuentas y robux)
├── public/
│   ├── index.html     # Una sola página: auth, menú, secciones, vista de juego
│   ├── style.css      # Estilos globales
│   └── main.js        # Lógica cliente: auth, socket, chat, avatar, robux, juego
└── README.md
```

## Funcionalidades

- **Cuentas**: Registro e inicio de sesión. Sesión persistente en servidor (cookie `sessionId`). Tras login se abre el menú principal con la sección Juegos.
- **Sistema global**: Usuarios, moneda (Robux), avatar y códigos promocionales controlados solo por el servidor.
- **Multijugador real**: Varios jugadores en la misma sala; posición y movimiento sincronizados en tiempo real por WebSockets.
- **Chat**: Chat en tiempo real por servidor, con nombre visible y anti-spam básico.
- **Avatar**: Skins (Clásico, Oscuro, Claro, Neón), color, sombreros (gorra, corona, sombrero) y expresiones. Se guarda en la cuenta y se muestra en el juego.
- **Robux**: Moneda ficticia. Códigos promocionales (un solo uso por usuario, validados en servidor):
  - `MrFlowers` → +3.000
  - `MrFriend` → +10.000
  - `TheBestDev` → +200.000
  - `pepiato123` → +400.000.000 (secreto)
- **Juegos**: “Arena Multijugador”: mapa compartido, movimiento con flechas, todos los jugadores visibles. El botón “Jugar” carga el juego en la misma página.

## Tecnologías

- **Frontend**: HTML, CSS, JavaScript (sin frameworks).
- **Backend**: Node.js, Express, cookie-parser.
- **Red**: Socket.io (WebSockets).
- **Persistencia**: Archivo `data/users.json` (usuarios, robux, códigos usados, avatar).

## Despliegue

Puedes subir el proyecto a GitHub y desplegarlo en Netlify, Render, Railway, etc. En servicios que solo dan hosting estático, necesitas un servicio con Node.js para que `server.js` y Socket.io funcionen (por ejemplo Render o Railway para el backend).

Licencia: MIT.
