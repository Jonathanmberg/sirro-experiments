const WebSocket = require('ws');
const fs = require('fs').promises;
const path = require('path');

// Server configuration
const PORT = process.env.PORT || 3000;
const BOARD_FILE = path.join(__dirname, 'board.json');

// Data structures for our board
let boardState = {
  strokes: [],
  notes: [],
  users: new Map()
};

// Logical clock for tracking operations
let logicalClock = 0;

// User presence tracking
const generateUserId = () => {
  return Math.random().toString(36).substring(2, 10);
};

const generateUserName = () => {
  const adjectives = ['Quick', 'Clever', 'Bright', 'Smart', 'Wise', 'Swift'];
  const nouns = ['Fox', 'Owl', 'Bear', 'Wolf', 'Eagle', 'Hawk'];
  return `${adjectives[Math.floor(Math.random() * adjectives.length)]}${nouns[Math.floor(Math.random() * nouns.length)]}`;
};

const generateUserColor = () => {
  const colors = ['#111111', '#e63946', '#1d70e0', '#2a9d4b'];
  return colors[Math.floor(Math.random() * colors.length)];
};

// Load board state from file
async function loadBoard() {
  try {
    const data = await fs.readFile(BOARD_FILE, 'utf8');
    boardState = JSON.parse(data);
    console.log('Loaded board state from file');
  } catch (error) {
    console.log('No existing board file found, starting fresh');
    boardState = {
      strokes: [],
      notes: [],
      users: new Map()
    };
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

// Create WebSocket server
const wss = new WebSocket.Server({ port: PORT });

console.log(`Server listening on port ${PORT}`);

// Handle new WebSocket connections
wss.on('connection', (ws) => {
  // Assign user ID and name
  const userId = generateUserId();
  const userName = generateUserName();
  const userColor = generateUserColor();

  // Add user to board state
  boardState.users.set(userId, {
    id: userId,
    name: userName,
    color: userColor,
    ws: ws
  });

  console.log(`User ${userName} (${userId}) connected`);

  // Send current board state to new user
  ws.send(JSON.stringify({
    type: 'init',
    board: boardState,
    userId: userId
  }));

  // Handle messages from client
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      // Increment logical clock
      logicalClock++;

      switch (data.type) {
        case 'stroke':
          handleStroke(ws, data, userId, logicalClock);
          break;
        case 'note-add':
          handleNoteAdd(ws, data, userId, logicalClock);
          break;
        case 'note-move':
          handleNoteMove(ws, data, userId, logicalClock);
          break;
        case 'note-edit':
          handleNoteEdit(ws, data, userId, logicalClock);
          break;
        case 'undo':
          handleUndo(ws, data, userId, logicalClock);
          break;
        case 'cursor':
          handleCursor(ws, data, userId);
          break;
        default:
          console.log('Unknown message type:', data.type);
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });

  // Handle client disconnect
  ws.on('close', () => {
    boardState.users.delete(userId);
    console.log(`User ${userId} disconnected`);

    // Notify others about user leaving
    broadcast({
      type: 'user-left',
      userId: userId
    });
  });

  // Handle errors
  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    boardState.users.delete(userId);
  });
});

// Handle stroke data
function handleStroke(ws, data, userId, clock) {
  const stroke = {
    id: Date.now() + Math.random(),
    userId: userId,
    points: data.points,
    color: data.color,
    timestamp: Date.now(),
    clock: clock
  };

  boardState.strokes.push(stroke);

  // Broadcast stroke to all clients
  broadcast({
    type: 'stroke',
    stroke: stroke
  });

  // Save board state
  saveBoard();
}

// Handle adding a note
function handleNoteAdd(ws, data, userId, clock) {
  const note = {
    id: Date.now() + Math.random(),
    userId: userId,
    x: data.x,
    y: data.y,
    text: '',
    timestamp: Date.now(),
    clock: clock
  };

  boardState.notes.push(note);

  // Broadcast note addition to all clients
  broadcast({
    type: 'note-add',
    note: note
  });

  // Save board state
  saveBoard();
}

// Handle moving a note
function handleNoteMove(ws, data, userId, clock) {
  const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);

  if (noteIndex !== -1) {
    // Update note position
    boardState.notes[noteIndex].x = data.x;
    boardState.notes[noteIndex].y = data.y;
    boardState.notes[noteIndex].clock = clock;

    // Broadcast note movement to all clients
    broadcast({
      type: 'note-move',
      noteId: data.noteId,
      x: data.x,
      y: data.y
    });

    // Save board state
    saveBoard();
  }
}

// Handle editing note text
function handleNoteEdit(ws, data, userId, clock) {
  const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);

  if (noteIndex !== -1) {
    // For concurrent text editing, we'll implement character-level merging
    // Store the edit operation in a queue for later processing
    const editOp = {
      type: 'text-edit',
      noteId: data.noteId,
      text: data.text,
      userId: userId,
      clock: clock
    };

    // For simplicity in this implementation, we'll just apply the edit directly
    // In a real implementation, we'd merge character-level changes properly
    boardState.notes[noteIndex].text = data.text;
    boardState.notes[noteIndex].clock = clock;

    // Broadcast note text change to all clients
    broadcast({
      type: 'note-edit',
      noteId: data.noteId,
      text: data.text
    });

    // Save board state
    saveBoard();
  }
}

// Handle undo operation
function handleUndo(ws, data, userId, clock) {
  // Find the last stroke by this user
  const userStrokes = boardState.strokes.filter(s => s.userId === userId);
  if (userStrokes.length > 0) {
    const lastStroke = userStrokes[userStrokes.length - 1];
    const strokeIndex = boardState.strokes.findIndex(s => s.id === lastStroke.id);

    if (strokeIndex !== -1) {
      boardState.strokes.splice(strokeIndex, 1);

      // Broadcast undo to all clients
      broadcast({
        type: 'undo',
        strokeId: lastStroke.id
      });

      // Save board state
      saveBoard();
    }
  }
}

// Handle cursor position updates
function handleCursor(ws, data, userId) {
  // Broadcast cursor position to other users
  broadcast({
    type: 'cursor-update',
    userId: userId,
    x: data.x,
    y: data.y
  }, userId); // Don't send back to sender
}

// Broadcast message to all connected clients
function broadcast(message, excludeUserId = null) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN &&
        (excludeUserId === null ||
         !boardState.users.get(excludeUserId) ||
         boardState.users.get(excludeUserId).ws !== client)) {
      client.send(JSON.stringify(message));
    }
  });
}

// Load board on startup
loadBoard().then(() => {
  console.log('Board initialized');
});