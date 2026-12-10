const WebSocket = require('ws');
const http = require('http');
const fs = require('fs').promises;
const path = require('path');

// Board state
let boardState = {
  strokes: [],
  notes: [],
  // Store user presence information
  users: new Map(),
  // Logical clocks for conflict resolution
  logicalClock: 0
};

// File to persist board state
const BOARD_FILE = path.join(__dirname, 'board.json');

// Load board state from file on startup
async function loadBoard() {
  try {
    const data = await fs.readFile(BOARD_FILE, 'utf8');
    boardState = JSON.parse(data);
    console.log('Loaded board state from file');
  } catch (error) {
    console.log('No existing board file found, starting fresh');
  }
}

// Save board state to file
async function saveBoard() {
  try {
    await fs.writeFile(BOARD_FILE, JSON.stringify(boardState, null, 2));
    console.log('Saved board state to file');
  } catch (error) {
    console.error('Failed to save board:', error);
  }
}

// Generate a unique ID for board elements
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// Increment logical clock and return new timestamp
function incrementClock() {
  boardState.logicalClock++;
  return boardState.logicalClock;
}

// Server setup
const PORT = process.env.PORT || 3000;

// Create HTTP server
const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/') {
      // Serve the HTML file
      const html = await fs.readFile(path.join(__dirname, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(html);
    } else {
      // Serve static files if they exist
      const filePath = path.join(__dirname, req.url);
      const fileContent = await fs.readFile(filePath);
      res.writeHead(200);
      res.end(fileContent);
    }
  } catch (error) {
    res.writeHead(404);
    res.end('Not found');
  }
});

// Create WebSocket server
const wss = new WebSocket.Server({ server });

console.log(`Server starting on port ${PORT}`);

// Handle new connections
wss.on('connection', (ws, req) => {
  const userId = generateId();
  const userName = `User${Math.floor(Math.random() * 1000)}`;
  const userColor = ['#111111', '#e63946', '#1d70e0', '#2a9d4b'][Math.floor(Math.random() * 4)];

  // Add user to board state
  boardState.users.set(userId, { name: userName, color: userColor });

  // Send initial board state to new user
  ws.send(JSON.stringify({
    type: 'initialState',
    board: boardState,
    userId: userId
  }));

  // Broadcast user joined message
  wss.clients.forEach(client => {
    if (client !== ws && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({
        type: 'userJoined',
        user: { id: userId, name: userName, color: userColor }
      }));
    }
  });

  // Handle messages from client
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'strokeStart':
          // Add stroke to board
          const strokeId = generateId();
          boardState.strokes.push({
            id: strokeId,
            points: data.points,
            color: data.color,
            userId: userId,
            timestamp: incrementClock()
          });
          broadcastMessage({
            type: 'strokeAdded',
            stroke: {
              id: strokeId,
              points: data.points,
              color: data.color,
              userId: userId,
              timestamp: boardState.logicalClock
            }
          });
          break;

        case 'strokeUpdate':
          // Update existing stroke
          const strokeIndex = boardState.strokes.findIndex(s => s.id === data.strokeId);
          if (strokeIndex !== -1) {
            boardState.strokes[strokeIndex].points = data.points;
            broadcastMessage({
              type: 'strokeUpdated',
              strokeId: data.strokeId,
              points: data.points
            });
          }
          break;

        case 'strokeEnd':
          // Stroke is complete, no additional action needed here
          break;

        case 'addNote':
          const noteId = generateId();
          boardState.notes.push({
            id: noteId,
            x: data.x,
            y: data.y,
            text: '',
            userId: userId,
            timestamp: incrementClock()
          });
          broadcastMessage({
            type: 'noteAdded',
            note: {
              id: noteId,
              x: data.x,
              y: data.y,
              text: '',
              userId: userId,
              timestamp: boardState.logicalClock
            }
          });
          break;

        case 'updateNote':
          const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
          if (noteIndex !== -1) {
            boardState.notes[noteIndex].text = data.text;
            boardState.notes[noteIndex].timestamp = incrementClock();
            broadcastMessage({
              type: 'noteUpdated',
              noteId: data.noteId,
              text: data.text,
              timestamp: boardState.logicalClock
            });
          }
          break;

        case 'moveNote':
          const moveNoteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
          if (moveNoteIndex !== -1) {
            boardState.notes[moveNoteIndex].x = data.x;
            boardState.notes[moveNoteIndex].y = data.y;
            boardState.notes[moveNoteIndex].timestamp = incrementClock();
            broadcastMessage({
              type: 'noteMoved',
              noteId: data.noteId,
              x: data.x,
              y: data.y,
              timestamp: boardState.logicalClock
            });
          }
          break;

        case 'undo':
          // Find the last action by this user
          const lastStrokeIndex = boardState.strokes.findIndex(s => s.userId === userId);
          if (lastStrokeIndex !== -1) {
            const removedStroke = boardState.strokes.splice(lastStrokeIndex, 1)[0];
            broadcastMessage({
              type: 'strokeRemoved',
              strokeId: removedStroke.id
            });
          }
          break;

        case 'cursorMove':
          // Update cursor position for this user
          if (boardState.users.has(userId)) {
            boardState.users.get(userId).cursor = {
              x: data.x,
              y: data.y
            };
          }
          // Broadcast cursor position to others
          broadcastMessage({
            type: 'cursorUpdate',
            userId: userId,
            cursor: { x: data.x, y: data.y }
          });
          break;

        case 'userLeft':
          // Remove user from board state
          boardState.users.delete(userId);
          broadcastMessage({
            type: 'userLeft',
            userId: userId
          });
          break;
      }

      // Save board state after each change
      saveBoard();
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });

  // Handle client disconnect
  ws.on('close', () => {
    boardState.users.delete(userId);
    broadcastMessage({
      type: 'userLeft',
      userId: userId
    });
  });
});

// Broadcast message to all connected clients
function broadcastMessage(message) {
  const messageStr = JSON.stringify(message);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(messageStr);
    }
  });
}

// Start server
loadBoard().then(() => {
  server.listen(PORT, () => {
    console.log(`Server ready on port ${PORT}`);
  });
});