import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { networkInterfaces } from 'os';
import { readFile, stat } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Render sets PORT; locally we default to 8081
const PORT = process.env.PORT || 8081;
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.env.RENDER;
const HEARTBEAT_INTERVAL = 30000;
const DIST_DIR = join(__dirname, 'dist');

// MIME types for static file serving
const MIME_TYPES = {
  '.html':  'text/html; charset=utf-8',
  '.js':    'application/javascript; charset=utf-8',
  '.css':   'text/css; charset=utf-8',
  '.json':  'application/json; charset=utf-8',
  '.png':   'image/png',
  '.jpg':   'image/jpeg',
  '.jpeg':  'image/jpeg',
  '.gif':   'image/gif',
  '.svg':   'image/svg+xml',
  '.ico':   'image/x-icon',
  '.woff':  'font/woff',
  '.woff2': 'font/woff2',
  '.mp3':   'audio/mpeg',
  '.wav':   'audio/wav',
  '.ogg':   'audio/ogg',
  '.webp':  'image/webp',
};

// Room management: roomCode -> Set<WebSocket>
const rooms = new Map();

// ─── Static File Server ──────────────────────────────────────────────────────
async function serveStatic(req, res) {
  // Map URL to file path
  let urlPath = req.url.split('?')[0]; // strip query string
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = join(DIST_DIR, urlPath);

  // Security: prevent directory traversal
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error('Not a file');

    const data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Cache static assets aggressively (they have hashed filenames from Vite)
    const cacheControl = ext === '.html'
      ? 'no-cache'
      : 'public, max-age=31536000, immutable';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
    });
    res.end(data);
  } catch {
    // If file not found, serve index.html for SPA-like routing
    // But first check if it's a known page like controller.html
    try {
      // Try controller.html for /controller path
      if (urlPath === '/controller' || urlPath === '/controller/') {
        const data = await readFile(join(DIST_DIR, 'controller.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(data);
        return;
      }

      // Fallback to index.html
      const data = await readFile(join(DIST_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not Found');
    }
  }
}

// ─── HTTP Server ─────────────────────────────────────────────────────────────
const httpServer = createServer(async (req, res) => {
  if (IS_PRODUCTION) {
    // In production, serve static files from dist/
    await serveStatic(req, res);
  } else {
    // In dev, Vite handles static files; this server is just for WS relay
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Duck Hunt WebSocket Relay Server');
  }
});

// ─── WebSocket Server ────────────────────────────────────────────────────────
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws, req) => {
  try {
    // Parse room code from URL: /room/:roomCode
    const pathname = new URL(req.url, `http://${req.headers.host}`).pathname;
    const segments = pathname.split('/').filter(Boolean);

    if (segments.length < 2 || segments[0] !== 'room' || !segments[1]) {
      console.log('[?] Connection rejected — invalid room URL:', req.url);
      ws.close(1008, 'Invalid room URL. Use /room/:roomCode');
      return;
    }

    const roomCode = segments[1];
    ws.roomCode = roomCode;
    ws.isAlive = true;

    // Create room if it doesn't exist
    if (!rooms.has(roomCode)) {
      rooms.set(roomCode, new Set());
    }

    const room = rooms.get(roomCode);
    room.add(ws);

    console.log(`[${roomCode}] Client connected (${room.size} clients in room)`);

    // Handle pong responses for heartbeat
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    // Handle incoming messages — relay to all OTHER clients in the same room
    ws.on('message', (data) => {
      try {
        const message = data.toString();
        const room = rooms.get(ws.roomCode);

        if (!room) return;

        for (const client of room) {
          if (client !== ws && client.readyState === 1) {
            client.send(message);
          }
        }
      } catch (err) {
        console.error(`[${ws.roomCode}] Error relaying message:`, err.message);
      }
    });

    // Handle disconnection
    ws.on('close', () => {
      const room = rooms.get(ws.roomCode);

      if (room) {
        room.delete(ws);

        if (room.size === 0) {
          rooms.delete(ws.roomCode);
          console.log(`[${ws.roomCode}] Room closed (empty)`);
        } else {
          console.log(`[${ws.roomCode}] Client disconnected (${room.size} clients remaining)`);
        }
      }
    });

    // Handle errors — log but don't crash
    ws.on('error', (err) => {
      console.error(`[${ws.roomCode}] WebSocket error:`, err.message);
    });
  } catch (err) {
    console.error('[!] Error handling connection:', err.message);
    ws.close(1011, 'Internal server error');
  }
});

// Heartbeat: ping all clients every 30 seconds, terminate unresponsive ones
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) {
      console.log(`[${ws.roomCode || '?'}] Terminating unresponsive client`);
      return ws.terminate();
    }

    ws.isAlive = false;
    ws.ping();
  });
}, HEARTBEAT_INTERVAL);

wss.on('close', () => {
  clearInterval(heartbeat);
});

// ─── Detect LAN IPv4 addresses ──────────────────────────────────────────────
function getLanAddresses() {
  const interfaces = networkInterfaces();
  const addresses = [];

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }

  return addresses;
}

// ─── Start Server ────────────────────────────────────────────────────────────
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('Duck Hunt WebSocket Relay Server');
  console.log('-----------------------------------');
  console.log(`  Port: ${PORT}`);
  console.log(`  Mode: ${IS_PRODUCTION ? 'PRODUCTION (serving dist/)' : 'DEVELOPMENT (WS relay only)'}`);
  console.log('');

  if (IS_PRODUCTION) {
    console.log(`  App URL:  https://your-render-app.onrender.com`);
    console.log(`  WS URL:   wss://your-render-app.onrender.com/room/:code`);
  } else {
    const lanAddresses = getLanAddresses();
    const VITE_PORT = 5173;

    if (lanAddresses.length > 0) {
      console.log('  Local URLs:');
      console.log(`  -> Game:       http://localhost:${VITE_PORT}`);
      console.log(`  -> WebSocket:  ws://localhost:${PORT}`);
      console.log('');
      console.log('  LAN URLs (use these on your mobile):');
      for (const addr of lanAddresses) {
        console.log(`  -> Game:       http://${addr}:${VITE_PORT}`);
        console.log(`  -> WebSocket:  ws://${addr}:${PORT}`);
      }
    } else {
      console.log(`  -> Game:       http://localhost:${VITE_PORT}`);
      console.log(`  -> WebSocket:  ws://localhost:${PORT}`);
    }
  }

  console.log('');
  console.log('  Waiting for connections...');
  console.log('');
});
