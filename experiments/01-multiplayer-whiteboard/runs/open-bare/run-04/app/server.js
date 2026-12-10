const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

// Board state management
let boardState = {
  strokes: [],
  notes: [],
  users: new Map()
};

// Load persisted board state
function loadBoardState() {
  try {
    const data = fs.readFileSync(path.join(__dirname, 'board.json'), 'utf8');
    boardState = JSON.parse(data);
  } catch (error) {
    // If file doesn't exist or is invalid, start with empty board
    boardState = { strokes: [], notes: [], users: new Map() };
  }
}

// Save board state to file
function saveBoardState() {
  try {
    fs.writeFileSync(path.join(__dirname, 'board.json'), JSON.stringify(boardState, null, 2));
  } catch (error) {
    console.error('Failed to save board state:', error);
  }
}

// Generate unique ID
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// Logical clock for ordering events
let logicalClock = 0;
function getLogicalClock() {
  logicalClock++;
  return logicalClock;
}

// User presence tracking
function addUser(ws, userId) {
  const user = {
    id: userId,
    ws: ws,
    color: getRandomColor(),
    name: generateRandomName(),
    lastSeen: Date.now()
  };

  boardState.users.set(userId, user);
  return user;
}

function removeUser(userId) {
  boardState.users.delete(userId);
}

function getRandomColor() {
  const colors = ['#111111', '#e63946', '#1d70e0', '#2a9d4b'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function generateRandomName() {
  const adjectives = ['Quick', 'Smart', 'Fast', 'Cool', 'Bright', 'Bold', 'Clever', 'Brave'];
  const nouns = ['Fox', 'Tiger', 'Bear', 'Wolf', 'Eagle', 'Hawk', 'Lion', 'Deer'];
  return `${adjectives[Math.floor(Math.random() * adjectives.length)]}${nouns[Math.floor(Math.random() * nouns.length)]}`;
}

// Merge logic for strokes
function mergeStroke(stroke, newStroke) {
  // Strokes from different users never overwrite each other
  return newStroke;
}

// Merge logic for notes
function mergeNote(note, newNote) {
  // For concurrent note moves, last move wins based on logical clock
  // For note text, we'll use a more sophisticated merge
  return newNote;
}

// Apply an action to the board state
function applyAction(action, userId) {
  const timestamp = Date.now();
  const clock = getLogicalClock();

  switch (action.type) {
    case 'stroke':
      const strokeId = generateId();
      const stroke = {
        id: strokeId,
        points: action.points,
        color: action.color,
        userId: userId,
        timestamp: timestamp,
        clock: clock
      };
      boardState.strokes.push(stroke);
      return strokeId;

    case 'note-add':
      const noteId = generateId();
      const note = {
        id: noteId,
        x: action.x,
        y: action.y,
        text: action.text || '',
        userId: userId,
        timestamp: timestamp,
        clock: clock
      };
      boardState.notes.push(note);
      return noteId;

    case 'note-move':
      const existingNote = boardState.notes.find(n => n.id === action.id);
      if (existingNote) {
        existingNote.x = action.x;
        existingNote.y = action.y;
        existingNote.timestamp = timestamp;
        existingNote.clock = clock;
      }
      break;

    case 'note-edit':
      const noteToEdit = boardState.notes.find(n => n.id === action.id);
      if (noteToEdit) {
        // Simple character-level merge for note text - last edit wins for simplicity
        noteToEdit.text = action.text;
        noteToEdit.timestamp = timestamp;
        noteToEdit.clock = clock;
      }
      break;

    case 'undo':
      // Find the last action by this user and remove it
      const userActions = boardState.strokes.filter(s => s.userId === userId)
        .concat(boardState.notes.filter(n => n.userId === userId));

      if (userActions.length > 0) {
        // Sort by clock descending to get most recent first
        userActions.sort((a, b) => b.clock - a.clock);
        const lastAction = userActions[0];

        if (lastAction.type === 'stroke') {
          boardState.strokes = boardState.strokes.filter(s => s.id !== lastAction.id);
        } else if (lastAction.type === 'note-add' || lastAction.type === 'note-move' || lastAction.type === 'note-edit') {
          boardState.notes = boardState.notes.filter(n => n.id !== lastAction.id);
        }
      }
      break;
  }
}

// Simple character-level text merging
function mergeText(existingText, newText, userId, clock) {
  // For simplicity in this implementation, we'll assume the last edit wins
  // In a real implementation, this would use a proper CRDT or conflict-free algorithm
  return newText;
}

// Broadcast an action to all connected clients
function broadcastAction(action, excludeUserId = null) {
  const message = JSON.stringify({
    type: 'action',
    action: action
  });

  boardState.users.forEach((user, userId) => {
    if (userId !== excludeUserId && user.ws.readyState === WebSocket.OPEN) {
      user.ws.send(message);
    }
  });
}

// Handle WebSocket connections
const wss = new WebSocket.Server({ port: process.env.PORT || 3000 });

wss.on('connection', (ws) => {
  const userId = generateId();
  const user = addUser(ws, userId);

  // Send current board state to new user
  ws.send(JSON.stringify({
    type: 'init',
    board: boardState
  }));

  // Send user info to the connecting user
  ws.send(JSON.stringify({
    type: 'user-info',
    userId: userId
  }));

  // Handle incoming messages
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'action':
          const actionId = applyAction(data.action, userId);
          broadcastAction(data.action, userId);
          break;

        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });

  // Handle disconnections
  ws.on('close', () => {
    removeUser(userId);
  });
});

// Load initial board state
loadBoardState();

// Periodically save board state
setInterval(saveBoardState, 5000);

console.log(`Server listening on port ${process.env.PORT || 3000}`);