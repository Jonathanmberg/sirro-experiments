const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Board state management
let boardState = {
  strokes: [],
  notes: [],
  // Logical clocks for each user
  clocks: {},
  // User presence tracking
  users: new Map()
};

// File to persist board state
const BOARD_FILE = 'board-state.json';

// Load existing board state from file
try {
  const data = fs.readFileSync(BOARD_FILE, 'utf8');
  boardState = JSON.parse(data);
} catch (err) {
  // File doesn't exist yet, use default state
  console.log('No existing board state found, starting fresh');
}

// Create HTTP server
const server = http.createServer((req, res) => {
  if (req.url === '/') {
    // Serve the client HTML file
    const indexPath = path.join(__dirname, 'index.html');
    fs.readFile(indexPath, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Error loading index.html');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(data);
    });
  } else if (req.url === '/client.js') {
    // Serve client-side JavaScript
    const jsPath = path.join(__dirname, 'client.js');
    fs.readFile(jsPath, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Error loading client.js');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(data);
    });
  } else if (req.url === '/style.css') {
    // Serve CSS
    const cssPath = path.join(__dirname, 'style.css');
    fs.readFile(cssPath, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Error loading style.css');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/css' });
      res.end(data);
    });
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

// Create WebSocket server
const wss = new WebSocket.Server({ server });

// Generate a random user name
function generateUserName() {
  const adjectives = ['Quick', 'Bold', 'Clever', 'Swift', 'Bright', 'Wise', 'Nimble', 'Smart'];
  const nouns = ['Fox', 'Tiger', 'Eagle', 'Wolf', 'Bear', 'Hawk', 'Lion', 'Owl'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `${adjective}${noun}${Math.floor(Math.random() * 1000)}`;
}

// Generate a random color
function generateRandomColor() {
  const colors = ['#111111', '#e63946', '#1d70e0', '#2a9d4b'];
  return colors[Math.floor(Math.random() * colors.length)];
}

// Save board state to file
function saveBoardState() {
  try {
    fs.writeFileSync(BOARD_FILE, JSON.stringify(boardState, null, 2));
  } catch (err) {
    console.error('Failed to save board state:', err);
  }
}

// Broadcast message to all connected clients
function broadcastMessage(message) {
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

// Handle WebSocket connections
wss.on('connection', (ws, req) => {
  // Assign user details
  const userId = Date.now().toString() + Math.random().toString(36).substr(2, 9);
  const userName = generateUserName();
  const userColor = generateRandomColor();

  // Store user info
  boardState.users.set(userId, {
    id: userId,
    name: userName,
    color: userColor,
    connected: true
  });

  // Send initial board state to new client
  ws.send(JSON.stringify({
    type: 'init',
    boardState: boardState,
    userId: userId
  }));

  // Notify others about new user
  broadcastMessage({
    type: 'userJoined',
    user: {
      id: userId,
      name: userName,
      color: userColor
    }
  });

  // Handle messages from client
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'strokeStart':
          // Add stroke to board state
          const strokeId = `stroke-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          const stroke = {
            id: strokeId,
            points: data.points,
            color: data.color,
            userId: data.userId,
            timestamp: Date.now(),
            clock: data.clock || 0
          };

          boardState.strokes.push(stroke);
          broadcastMessage({
            type: 'strokeAdded',
            stroke: stroke
          });
          saveBoardState();
          break;

        case 'strokeUpdate':
          // Update existing stroke (for smoothing)
          const existingStrokeIndex = boardState.strokes.findIndex(s => s.id === data.strokeId);
          if (existingStrokeIndex !== -1) {
            boardState.strokes[existingStrokeIndex].points = data.points;
            broadcastMessage({
              type: 'strokeUpdated',
              strokeId: data.strokeId,
              points: data.points
            });
          }
          break;

        case 'strokeEnd':
          // Stroke completed - no action needed here as it's already added
          break;

        case 'addNote':
          // Add a new note
          const noteId = `note-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          const note = {
            id: noteId,
            x: data.x,
            y: data.y,
            text: data.text,
            userId: data.userId,
            timestamp: Date.now(),
            clock: data.clock || 0
          };

          boardState.notes.push(note);
          broadcastMessage({
            type: 'noteAdded',
            note: note
          });
          saveBoardState();
          break;

        case 'updateNote':
          // Update note text
          const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
          if (noteIndex !== -1) {
            boardState.notes[noteIndex].text = data.text;
            boardState.notes[noteIndex].clock = data.clock || 0;

            broadcastMessage({
              type: 'noteUpdated',
              noteId: data.noteId,
              text: data.text,
              clock: data.clock
            });
          }
          break;

        case 'moveNote':
          // Move note
          const moveNoteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
          if (moveNoteIndex !== -1) {
            boardState.notes[moveNoteIndex].x = data.x;
            boardState.notes[moveNoteIndex].y = data.y;
            boardState.notes[moveNoteIndex].clock = data.clock || 0;

            broadcastMessage({
              type: 'noteMoved',
              noteId: data.noteId,
              x: data.x,
              y: data.y,
              clock: data.clock
            });
          }
          break;

        case 'deleteNote':
          // Delete note
          boardState.notes = boardState.notes.filter(n => n.id !== data.noteId);
          broadcastMessage({
            type: 'noteDeleted',
            noteId: data.noteId
          });
          saveBoardState();
          break;

        case 'undo':
          // Undo last action by this user
          // Find the last action by this user
          const userActions = [];
          // Process strokes in reverse order
          for (let i = boardState.strokes.length - 1; i >= 0; i--) {
            if (boardState.strokes[i].userId === data.userId) {
              userActions.push({
                type: 'stroke',
                id: boardState.strokes[i].id
              });
              boardState.strokes.splice(i, 1);
            }
          }

          // Process notes in reverse order
          for (let i = boardState.notes.length - 1; i >= 0; i--) {
            if (boardState.notes[i].userId === data.userId) {
              userActions.push({
                type: 'note',
                id: boardState.notes[i].id
              });
              boardState.notes.splice(i, 1);
            }
          }

          // Send undo confirmation
          ws.send(JSON.stringify({
            type: 'undoConfirmed',
            actions: userActions
          }));

          // Broadcast to others
          broadcastMessage({
            type: 'undoPerformed',
            userId: data.userId,
            actions: userActions
          });

          saveBoardState();
          break;

        case 'clockUpdate':
          // Update user's logical clock
          if (!boardState.clocks[data.userId]) {
            boardState.clocks[data.userId] = 0;
          }
          boardState.clocks[data.userId] = Math.max(
            boardState.clocks[data.userId],
            data.clock
          );
          break;

        default:
          console.log(`Unknown message type: ${data.type}`);
      }
    } catch (err) {
      console.error('Error processing message:', err);
    }
  });

  // Handle client disconnect
  ws.on('close', () => {
    if (boardState.users.has(userId)) {
      boardState.users.get(userId).connected = false;

      // Notify others about user leaving
      broadcastMessage({
        type: 'userLeft',
        userId: userId
      });
    }
  });
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down gracefully...');
  saveBoardState();
  process.exit(0);
});