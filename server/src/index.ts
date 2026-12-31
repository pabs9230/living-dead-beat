import 'dotenv/config';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { v4 as uuidv4 } from 'uuid';
import { LobbyManager } from './lobby/LobbyManager';
import { ForgetClient, handleClientMessage } from './messageHandler';

const PORT = process.env.WS_PORT ? parseInt(process.env.WS_PORT) : 4041;
const HOST = process.env.WS_HOST || '0.0.0.0';
const TICK_RATE = 20; // 20 FPS
const TICK_INTERVAL = 1000 / TICK_RATE;
const LOBBY_LIST_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 10000;

const httpServer = createServer();
const wss = new WebSocketServer({ server: httpServer, maxPayload: 4096 });
const clients = new Map<string, WebSocket>();
const unansweredPings = new WeakSet<WebSocket>();
const lobbies = new LobbyManager((playerId, event) => {
  const client = clients.get(playerId);
  if (client?.readyState === WebSocket.OPEN) client.send(JSON.stringify(event));
});

wss.on('connection', (ws: WebSocket) => {
  const playerId = uuidv4();
  clients.set(playerId, ws);
  console.log(`Client connected: ${playerId}`);
  lobbies.SendList([playerId]);

  ws.on('message', (data: Buffer) => {
    try {
      const message = JSON.parse(data.toString());
      handleClientMessage(playerId, message, lobbies);
    } catch (err) {
      console.error('Failed to parse message:', err);
    }
  });

  ws.on('pong', () => unansweredPings.delete(ws));

  ws.on('close', () => {
    console.log(`Client disconnected: ${playerId}`);
    clients.delete(playerId);
    ForgetClient(playerId, lobbies);
  });

  ws.on('error', (err) => {
    console.error(`WebSocket error for ${playerId}:`, err);
  });
});

setInterval(() => lobbies.Tick(), TICK_INTERVAL);
setInterval(() => lobbies.SendList(clients.keys()), LOBBY_LIST_INTERVAL_MS);

// A phone that loses its network never says goodbye, and its creep would stay in the match.
setInterval(() => {
  for (const ws of clients.values()) {
    if (unansweredPings.has(ws)) {
      ws.terminate();
      continue;
    }
    unansweredPings.add(ws);
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

httpServer.listen(PORT, HOST, () => {
  console.log(`Living Dead Beat server running on ${HOST}:${PORT}`);
});
