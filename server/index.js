const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Admin Credentials
const ADMIN_EMAIL = 'imandi.kesava2004@gmail.com';
const ADMIN_PASS = '@#^Kbr@!Let__*sConnect464';

const roomsFile = path.join(__dirname, 'rooms.json');
const vapidKeysFile = path.join(__dirname, 'vapidKeys.json');
const subscriptionsFile = path.join(__dirname, 'subscriptions.json');

// Databases
if (!fs.existsSync(roomsFile)) fs.writeFileSync(roomsFile, JSON.stringify([]));
if (!fs.existsSync(subscriptionsFile)) fs.writeFileSync(subscriptionsFile, JSON.stringify({}));

// Setup Web Push VAPID Keys
let vapidKeys;
if (fs.existsSync(vapidKeysFile)) {
  vapidKeys = JSON.parse(fs.readFileSync(vapidKeysFile));
} else {
  vapidKeys = webpush.generateVAPIDKeys();
  fs.writeFileSync(vapidKeysFile, JSON.stringify(vapidKeys, null, 2));
}

webpush.setVapidDetails(
  'mailto:imandi.kesava2004@gmail.com',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

const getSavedRooms = () => {
  try { return JSON.parse(fs.readFileSync(roomsFile)); } catch (err) { return []; }
};
const saveRooms = (rooms) => fs.writeFileSync(roomsFile, JSON.stringify(rooms, null, 2));

const getSubscriptions = () => {
  try { return JSON.parse(fs.readFileSync(subscriptionsFile)); } catch (err) { return {}; }
};
const saveSubscriptions = (subs) => fs.writeFileSync(subscriptionsFile, JSON.stringify(subs, null, 2));

// --- REST Endpoints --- //

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  if (email === ADMIN_EMAIL && password === ADMIN_PASS) {
    return res.json({ success: true, token: 'admin-super-secret-token' });
  }
  return res.status(401).json({ success: false, message: 'Invalid credentials' });
});

app.get('/api/rooms', (req, res) => res.json(getSavedRooms()));

app.post('/api/rooms', (req, res) => {
  const { id, name } = req.body;
  const rooms = getSavedRooms();
  const newRoom = { id, name, limit: 2, createdAt: Date.now() };
  rooms.push(newRoom);
  saveRooms(rooms);
  res.json(newRoom);
});

app.put('/api/rooms/:id', (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  const rooms = getSavedRooms();
  const roomIndex = rooms.findIndex((r) => r.id === id);
  if (roomIndex > -1) {
    if (name) rooms[roomIndex].name = name;
    saveRooms(rooms);
    return res.json(rooms[roomIndex]);
  }
  res.status(404).json({ message: 'Room not found' });
});

app.put('/api/rooms/:id/limit', (req, res) => {
  const { id } = req.params;
  const { limit } = req.body;
  const rooms = getSavedRooms();
  const roomIndex = rooms.findIndex((r) => r.id === id);
  if (roomIndex > -1) {
    rooms[roomIndex].limit = Number(limit);
    saveRooms(rooms);
    return res.json(rooms[roomIndex]);
  }
  res.status(404).json({ message: 'Room not found' });
});

app.delete('/api/rooms/:id', (req, res) => {
  const { id } = req.params;
  let rooms = getSavedRooms();
  rooms = rooms.filter((r) => r.id !== id);
  saveRooms(rooms);
  res.json({ success: true });
});

app.get('/api/rooms/:id', (req, res) => {
  const { id } = req.params;
  const rooms = getSavedRooms();
  const room = rooms.find((r) => r.id === id);
  if (room) res.json(room);
  else res.status(404).json({ message: 'Room not found' });
});

// --- Push Notification Endpoints --- //
app.get('/api/vapidPublicKey', (req, res) => res.send(vapidKeys.publicKey));

app.post('/api/subscribe', (req, res) => {
  const { roomId, subscription } = req.body;
  const subs = getSubscriptions();
  subs[roomId] = subscription; 
  saveSubscriptions(subs);
  res.status(201).json({ success: true });
});

// --- Socket.IO WebRTC MESH Logic --- //
const roomUsers = {}; 
// roomUsers[roomId] = [ { socketId, name, isAdmin }, ... ]

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('admin-connect', () => socket.join('admin-room'));

  socket.on('ring-admin', ({ roomId, roomName }) => {
    io.to('admin-room').emit('incoming-ring', { roomId, roomName, socketId: socket.id });
  });

  socket.on('ring-guest', async ({ roomId }) => {
    const subs = getSubscriptions();
    const guestSubscription = subs[roomId];
    
    if (guestSubscription) {
      const payload = JSON.stringify({
        title: 'Incoming Call from Admin',
        body: 'Admin is ringing you in your private room! Click to connect.',
        url: `/room/${roomId}`
      });

      try {
        await webpush.sendNotification(guestSubscription, payload);
        socket.emit('ring-guest-success');
      } catch (err) {
        if (err.statusCode === 410) {
          delete subs[roomId];
          saveSubscriptions(subs);
        }
        socket.emit('ring-guest-error');
      }
    } else {
      socket.emit('ring-guest-not-subscribed');
    }
  });

  socket.on('join-room', ({ roomId, name, isAdmin }) => {
    const rooms = getSavedRooms();
    const roomInfo = rooms.find((r) => r.id === roomId) || { limit: 2 };
    const roomLimit = roomInfo.limit || 2;

    if (!roomUsers[roomId]) roomUsers[roomId] = [];

    // Reject if full
    if (roomUsers[roomId].length >= roomLimit) {
      socket.emit('room-full');
      return;
    }

    if (roomUsers[roomId].some(u => u.socketId === socket.id)) return;

    const newUser = { socketId: socket.id, name, isAdmin };
    roomUsers[roomId].push(newUser);
    socket.join(roomId);

    // Get list of users already in room
    const existingUsers = roomUsers[roomId].filter(u => u.socketId !== socket.id);

    // MESH ARCHITECTURE: 
    // Return all existing users directly back to the joiner so they know who to call
    socket.emit('all-users', existingUsers);

    // Notify existing users that someone new arrived
    socket.to(roomId).emit('user-joined', newUser);

    // If Admin joins, trigger stop-ringing events across the system
    if (isAdmin) {
      io.to('admin-room').emit('ring-answered', roomId);
    }
  });

  // Targeted Signaling for Mesh Direct Tunneling
  socket.on('signal-offer', ({ target, caller, callerName, isAdmin, offer }) => {
    io.to(target).emit('signal-offer', { caller, callerName, isAdmin, offer });
  });

  socket.on('signal-answer', ({ target, caller, answer }) => {
    io.to(target).emit('signal-answer', { caller, answer });
  });

  socket.on('signal-ice-candidate', ({ target, caller, candidate }) => {
    io.to(target).emit('signal-ice-candidate', { caller, candidate });
  });

  socket.on('toggle-mute', ({ roomId, isMuted }) => {
    socket.to(roomId).emit('user-muted', { socketId: socket.id, isMuted });
  });

  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (room !== socket.id && room !== 'admin-room' && roomUsers[room]) {
        roomUsers[room] = roomUsers[room].filter(u => u.socketId !== socket.id);
        
        // Let everyone know specifically who disconnected
        socket.to(room).emit('user-disconnected', socket.id);
        
        if (roomUsers[room].length === 0) delete roomUsers[room];
      }
    }
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
