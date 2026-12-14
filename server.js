const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(__dirname));

const DEV_NICK = 'loshka';
const users = new Map();
const rooms = {
  'Сервер 1 • Главный': { players: new Map(), hung: 0 },
  'Сервер 2 • Уютный': { players: new Map(), hung: 0 },
  'Сервер 3 • Для друзей': { players: new Map(), hung: 0 }
};

function broadcastRoom(roomName, data) {
  const room = rooms[roomName];
  if (!room) return;
  const msg = JSON.stringify(data);
  room.players.forEach((p) => {
    if (p.ws.readyState === WebSocket.OPEN) p.ws.send(msg);
  });
}

function getRoomList() {
  return Object.keys(rooms).map((name) => ({
    name,
    count: rooms[name].players.size
  }));
}

wss.on('connection', (ws) => {
  let currentUser = null;
  let currentRoom = null;

  ws.send(JSON.stringify({ type: 'rooms', rooms: getRoomList() }));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }

    if (msg.type === 'auth') {
      const nick = String(msg.nick || '').trim().slice(0, 16);
      const pass = String(msg.pass || '').trim();
      if (!nick || !pass) {
        ws.send(JSON.stringify({ type: 'auth_err', text: 'Введи ник и пароль' }));
        return;
      }
      const key = nick.toLowerCase();
      const isDev = key === DEV_NICK;
      if (users.has(key)) {
        const u = users.get(key);
        if (u.pass !== pass) {
          ws.send(JSON.stringify({ type: 'auth_err', text: 'Неверный пароль!' }));
          return;
        }
        currentUser = u;
      } else {
        currentUser = {
          nick,
          pass,
          isDev,
          coins: isDev ? 9999 : (Number(msg.savedCoins) || 0),
          equipped: msg.savedEquipped || { hat: 'hat0', hair: 'hair0', outfit: 'out0' }
        };
        users.set(key, currentUser);
      }
      ws.send(JSON.stringify({
        type: 'auth_ok',
        user: { nick: currentUser.nick, isDev: currentUser.isDev, coins: currentUser.coins, equipped: currentUser.equipped },
        rooms: getRoomList()
      }));
    }

    if (msg.type === 'join' && currentUser) {
      if (currentRoom && rooms[currentRoom]) {
        rooms[currentRoom].players.delete(currentUser.nick);
        broadcastRoom(currentRoom, { type: 'leave', nick: currentUser.nick });
      }
      currentRoom = rooms[msg.room] ? msg.room : 'Сервер 1 • Главный';
      const room = rooms[currentRoom];
      const playerObj = {
        ws,
        nick: currentUser.nick,
        isDev: currentUser.isDev,
        x: 190,
        floor: 2,
        dir: 1,
        equipped: currentUser.equipped,
        say: ''
      };
      room.players.set(currentUser.nick, playerObj);

      const others = [];
      room.players.forEach((p) => {
        if (p.nick !== currentUser.nick) {
          others.push({ nick: p.nick, isDev: p.isDev, x: p.x, floor: p.floor, dir: p.dir, equipped: p.equipped });
        }
      });

      ws.send(JSON.stringify({ type: 'joined', room: currentRoom, others, hung: room.hung }));
      broadcastRoom(currentRoom, {
        type: 'player_join',
        player: { nick: playerObj.nick, isDev: playerObj.isDev, x: playerObj.x, floor: playerObj.floor, dir: playerObj.dir, equipped: playerObj.equipped }
      });
      wss.clients.forEach((c) => {
        if (c.readyState === WebSocket.OPEN) c.send(JSON.stringify({ type: 'rooms', rooms: getRoomList() }));
      });
    }

    if (msg.type === 'move' && currentUser && currentRoom) {
      const p = rooms[currentRoom].players.get(currentUser.nick);
      if (p) {
        p.x = msg.x;
        p.floor = msg.floor;
        p.dir = msg.dir;
        p.equipped = msg.equipped || p.equipped;
        currentUser.equipped = p.equipped;
        broadcastRoom(currentRoom, { type: 'player_move', nick: p.nick, x: p.x, floor: p.floor, dir: p.dir, equipped: p.equipped });
      }
    }

    if (msg.type === 'chat' && currentUser && currentRoom) {
      const text = String(msg.text || '').trim().slice(0, 80);
      if (text) {
        broadcastRoom(currentRoom, { type: 'chat', nick: currentUser.nick, isDev: currentUser.isDev, text });
      }
    }

    if (msg.type === 'tree_hang' && currentUser && currentRoom) {
      const room = rooms[currentRoom];
      room.hung = (room.hung + 1) % 6;
      if (!currentUser.isDev) currentUser.coins += 1;
      broadcastRoom(currentRoom, { type: 'tree_sync', hung: room.hung, by: currentUser.nick });
    }

    if (msg.type === 'dev_cmd' && currentUser && currentUser.isDev && currentRoom) {
      if (msg.cmd === 'announce') {
        broadcastRoom(currentRoom, { type: 'announce', text: String(msg.text || 'Привет от разработчика!') });
      }
      if (msg.cmd === 'gift_all') {
        rooms[currentRoom].players.forEach((p) => {
          p.ws.send(JSON.stringify({ type: 'gift', amount: 5 }));
        });
      }
      if (msg.cmd === 'reset_toys') {
        rooms[currentRoom].hung = 0;
        broadcastRoom(currentRoom, { type: 'reset_toys' });
      }
    }
  });

  ws.on('close', () => {
    if (currentUser && currentRoom && rooms[currentRoom]) {
      rooms[currentRoom].players.delete(currentUser.nick);
      broadcastRoom(currentRoom, { type: 'leave', nick: currentUser.nick });
      wss.clients.forEach((c) => {
        if (c.readyState === WebSocket.OPEN) c.send(JSON.stringify({ type: 'rooms', rooms: getRoomList() }));
      });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port ' + PORT));
