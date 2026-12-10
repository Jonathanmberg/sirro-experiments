const WebSocket = require('ws');
const fs = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Server configuration
const PORT = process.env.PORT || 3000;
const BOARD_FILE = path.join(__dirname, 'board.json');

// In-memory storage for active connections and board state
let clients = new Map();
let boardState = {
  strokes: [],
  notes: [],
  undoStack: []
};
let nextStrokeId = 1;
let nextNoteId = 1;

// Load saved board state
async function loadBoard() {
  try {
    const data = await fs.readFile(BOARD_FILE, 'utf8');
    boardState = JSON.parse(data);
    console.log('Loaded board from file');
  } catch (error) {
    console.log('No saved board found, starting fresh');
    // Initialize with empty board
    boardState = {
      strokes: [],
      notes: [],
      undoStack: []
    };
  }
}

// Save board state to file
async function saveBoard() {
  try {
    await fs.writeFile(BOARD_FILE, JSON.stringify(boardState, null, 2));
    console.log('Board saved to file');
  } catch (error) {
    console.error('Failed to save board:', error);
  }
}

// Generate a random username
function generateUsername() {
  const adjectives = ['Quick', 'Smart', 'Fast', 'Bold', 'Clever', 'Bright', 'Wise', 'Swift'];
  const nouns = ['Fox', 'Tiger', 'Eagle', 'Wolf', 'Bear', 'Hawk', 'Lion', 'Owl'];
  const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const number = Math.floor(Math.random() * 100);
  return `${adjective}${noun}${number}`;
}

// Generate a random color
function generateColor() {
  const colors = ['#111111', '#e63946', '#1d70e0', '#2a9d4b'];
  return colors[Math.floor(Math.random() * colors.length)];
}

// Create WebSocket server
const wss = new WebSocket.Server({ port: PORT });

console.log(`Server starting on port ${PORT}`);

wss.on('connection', (ws, req) => {
  // Assign user properties
  const userId = uuidv4();
  const username = generateUsername();
  const color = generateColor();

  // Store client info
  const clientInfo = {
    id: userId,
    username,
    color,
    ws,
    isConnected: true
  };

  clients.set(userId, clientInfo);
  console.log(`Client connected: ${username} (${userId})`);

  // Send initial board state to new client
  ws.send(JSON.stringify({
    type: 'initial-state',
    board: boardState,
    userId: userId,
    username: username,
    color: color
  }));

  // Send presence update to others
  broadcast({
    type: 'presence-update',
    users: Array.from(clients.values()).map(c => ({
      id: c.id,
      username: c.username,
      color: c.color
    }))
  });

  // Handle messages from client
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'stroke-start':
          handleStrokeStart(data, userId);
          break;
        case 'stroke-move':
          handleStrokeMove(data, userId);
          break;
        case 'stroke-end':
          handleStrokeEnd(data, userId);
          break;
        case 'add-note':
          handleAddNote(data, userId);
          break;
        case 'update-note':
          handleUpdateNote(data, userId);
          break;
        case 'move-note':
          handleMoveNote(data, userId);
          break;
        case 'delete-note':
          handleDeleteNote(data, userId);
          break;
        case 'undo':
          handleUndo(data, userId);
          break;
        case 'offline-toggle':
          handleOfflineToggle(data, userId);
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
    clients.delete(userId);
    console.log(`Client disconnected: ${username}`);

    // Send presence update to others
    broadcast({
      type: 'presence-update',
      users: Array.from(clients.values()).map(c => ({
        id: c.id,
        username: c.username,
        color: c.color
      }))
    });
  });

  // Handle errors
  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    clients.delete(userId);
  });
});

// Message handlers
function handleStrokeStart(data, userId) {
  const strokeId = nextStrokeId++;
  const stroke = {
    id: strokeId,
    userId: userId,
    points: data.points,
    color: data.color,
    timestamp: Date.now()
  };

  boardState.strokes.push(stroke);

  // Broadcast to all clients
  broadcast({
    type: 'stroke-start',
    stroke: stroke
  });

  // Add to undo stack
  boardState.undoStack.push({
    type: 'stroke',
    id: strokeId,
    action: 'add'
  });

  // Save board state
  saveBoard();
}

function handleStrokeMove(data, userId) {
  // Find existing stroke and update it
  const strokeIndex = boardState.strokes.findIndex(s => s.id === data.strokeId);
  if (strokeIndex !== -1) {
    boardState.strokes[strokeIndex].points = data.points;

    // Broadcast to all clients
    broadcast({
      type: 'stroke-move',
      strokeId: data.strokeId,
      points: data.points
    });
  }
}

function handleStrokeEnd(data, userId) {
  // Broadcast stroke end to all clients
  broadcast({
    type: 'stroke-end',
    strokeId: data.strokeId
  });
}

function handleAddNote(data, userId) {
  const noteId = nextNoteId++;
  const note = {
    id: noteId,
    userId: userId,
    x: data.x,
    y: data.y,
    text: data.text || '',
    timestamp: Date.now()
  };

  boardState.notes.push(note);

  // Broadcast to all clients
  broadcast({
    type: 'add-note',
    note: note
  });

  // Add to undo stack
  boardState.undoStack.push({
    type: 'note',
    id: noteId,
    action: 'add'
  });

  // Save board state
  saveBoard();
}

function handleUpdateNote(data, userId) {
  const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
  if (noteIndex !== -1) {
    // For concurrent editing, we'll use a simple approach - last write wins
    boardState.notes[noteIndex].text = data.text;

    // Broadcast to all clients
    broadcast({
      type: 'update-note',
      noteId: data.noteId,
      text: data.text
    });

    // Save board state
    saveBoard();
  }
}

function handleMoveNote(data, userId) {
  const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
  if (noteIndex !== -1) {
    boardState.notes[noteIndex].x = data.x;
    boardState.notes[noteIndex].y = data.y;

    // Broadcast to all clients
    broadcast({
      type: 'move-note',
      noteId: data.noteId,
      x: data.x,
      y: data.y
    });

    // Save board state
    saveBoard();
  }
}

function handleDeleteNote(data, userId) {
  const noteIndex = boardState.notes.findIndex(n => n.id === data.noteId);
  if (noteIndex !== -1) {
    const removedNote = boardState.notes.splice(noteIndex, 1)[0];

    // Broadcast to all clients
    broadcast({
      type: 'delete-note',
      noteId: data.noteId
    });

    // Add to undo stack
    boardState.undoStack.push({
      type: 'note',
      id: removedNote.id,
      action: 'delete',
      data: removedNote
    });

    // Save board state
    saveBoard();
  }
}

function handleUndo(data, userId) {
  if (boardState.undoStack.length > 0) {
    const lastAction = boardState.undoStack.pop();

    switch (lastAction.type) {
      case 'stroke':
        if (lastAction.action === 'add') {
          const strokeIndex = boardState.strokes.findIndex(s => s.id === lastAction.id);
          if (strokeIndex !== -1) {
            boardState.strokes.splice(strokeIndex, 1);

            // Broadcast to all clients
            broadcast({
              type: 'undo-stroke',
              strokeId: lastAction.id
            });
          }
        }
        break;

      case 'note':
        if (lastAction.action === 'add') {
          const noteIndex = boardState.notes.findIndex(n => n.id === lastAction.id);
          if (noteIndex !== -1) {
            boardState.notes.splice(noteIndex, 1);

            // Broadcast to all clients
            broadcast({
              type: 'undo-note',
              noteId: lastAction.id
            });
          }
        } else if (lastAction.action === 'delete') {
          boardState.notes.push(lastAction.data);

          // Broadcast to all clients
          broadcast({
            type: 'add-note',
            note: lastAction.data
          });
        }
        break;
    }

    // Save board state
    saveBoard();
  }
}

function handleOfflineToggle(data, userId) {
  // This is handled on the client side - we just broadcast the status
  broadcast({
    type: 'offline-status',
    status: data.status
  });
}

// Broadcast message to all connected clients
function broadcast(message) {
  const messageString = JSON.stringify(message);
  clients.forEach(client => {
    if (client.isConnected) {
      try {
        client.ws.send(messageString);
      } catch (error) {
        console.error('Error sending message to client:', error);
      }
    }
  });
}

// Load board on startup
loadBoard().then(() => {
  console.log('Server ready');
});