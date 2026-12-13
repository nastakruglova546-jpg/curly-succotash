const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

const rooms = {};

io.on('connection', (socket) => {
  socket.on('join', (roomId) => {
    socket.join(roomId);
    if (!rooms[roomId]) {
      rooms[roomId] = { players: {}, hung: [] };
    }
    rooms[roomId].players[socket.id] = { x: 240, y: 630 };
    socket.emit('state', rooms[roomId]);
    socket.to(roomId).emit('players', rooms[roomId].players);

    socket.on('move', (pos) => {
      if (!rooms[roomId]) return;
      rooms[roomId].players[socket.id] = pos;
      socket.to(roomId).emit('players', rooms[roomId].players);
    });

    socket.on('hang', (ornament) => {
      if (!rooms[roomId]) return;
      rooms[roomId].hung.push(ornament);
      io.to(roomId).emit('hung', rooms[roomId].hung);
    });

    socket.on('chat', (msg) => {
      if (!rooms[roomId]) return;
      socket.to(roomId).emit('chat', msg);
    });

    socket.on('emote', (data) => {
      if (!rooms[roomId]) return;
      socket.to(roomId).emit('emote', data);
    });

    socket.on('disconnect', () => {
      if (!rooms[roomId]) return;
      delete rooms[roomId].players[socket.id];
      socket.to(roomId).emit('players', rooms[roomId].players);
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server running on port', PORT));
