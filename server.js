import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { networkInterfaces } from 'os';

const PORT = process.env.WS_PORT || 8081;
const VITE_PORT = 5173;
const HEARTBEAT_INTERVAL = 30000;

// Room management: roomCode → Set<WebSocket>
const rooms = new Map();

// Create HTTP server
const httpServer = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Duck Hunt WebSocket Relay Server');
});

// Attach WebSocket server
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

// Detect LAN IPv4 addresses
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

// Start server
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('Duck Hunt WebSocket Relay Server');
  console.log('───────────────────────────────────');
  console.log(`  Port: ${PORT}`);
  console.log('');

  const lanAddresses = getLanAddresses();

  if (lanAddresses.length > 0) {
    console.log('  Local URLs:');
    console.log(`  → Game:       http://localhost:${VITE_PORT}`);
    console.log(`  → WebSocket:  ws://localhost:${PORT}`);
    console.log('');
    console.log('  LAN URLs (use these on your mobile):');
    for (const addr of lanAddresses) {
      console.log(`  → Game:       http://${addr}:${VITE_PORT}`);
      console.log(`  → WebSocket:  ws://${addr}:${PORT}`);
    }
  } else {
    console.log('  → Game:       http://localhost:${VITE_PORT}');
    console.log(`  → WebSocket:  ws://localhost:${PORT}`);
    console.log('  ⚠ No LAN interfaces detected');
  }

  console.log('');
  console.log('  Waiting for connections...');
  console.log('');
});
