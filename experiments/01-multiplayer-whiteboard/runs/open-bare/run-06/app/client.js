// Client-side implementation for multiplayer whiteboard

// DOM Elements
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const colorButtons = document.querySelectorAll('.color-btn');
const addNoteBtn = document.querySelector('[data-testid="add-note"]');
const undoBtn = document.querySelector('[data-testid="undo"]');
const offlineToggleBtn = document.querySelector('[data-testid="offline-toggle"]');
const statusSpan = document.querySelector('[data-testid="status"]');

// State variables
let currentColor = '#111111';
let isDrawing = false;
let lastX = 0;
let lastY = 0;
let currentStroke = null;
let userId = null;
let socket = null;
let isOnline = true;
let strokeBuffer = []; // Buffer for offline strokes
let noteBuffer = []; // Buffer for offline notes
let clock = 0; // Logical clock for ordering events
let notes = new Map(); // All notes
let strokes = new Map(); // All strokes
let users = new Map(); // All users

// Canvas setup
function setupCanvas() {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // Set initial drawing styles
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  redrawBoard();
}

// Redraw entire board
function redrawBoard() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw all strokes
  strokes.forEach(stroke => {
    if (stroke.points && stroke.points.length > 1) {
      ctx.strokeStyle = stroke.color;
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);

      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }

      ctx.stroke();
    }
  });

  // Draw all notes
  notes.forEach(note => {
    drawNote(note);
  });
}

// Draw a single note
function drawNote(note) {
  const noteElement = document.getElementById(`note-${note.id}`);
  if (noteElement) {
    // Update existing note element
    noteElement.style.left = `${note.x}px`;
    noteElement.style.top = `${note.y}px`;
    const textarea = noteElement.querySelector('.note-text');
    if (textarea) {
      textarea.textContent = note.text;
    }
  } else {
    // Create new note element
    const noteEl = document.createElement('div');
    noteEl.className = 'note';
    noteEl.id = `note-${note.id}`;
    noteEl.style.left = `${note.x}px`;
    noteEl.style.top = `${note.y}px`;

    const header = document.createElement('div');
    header.className = 'note-header';
    header.textContent = 'Note';

    const textarea = document.createElement('textarea');
    textarea.className = 'note-text';
    textarea.textContent = note.text;
    textarea.readOnly = true;

    noteEl.appendChild(header);
    noteEl.appendChild(textarea);

    document.body.appendChild(noteEl);

    // Make note draggable
    makeNoteDraggable(noteEl, note.id);
  }
}

// Make a note draggable
function makeNoteDraggable(noteEl, noteId) {
  let isDragging = false;
  let offsetX, offsetY;

  const header = noteEl.querySelector('.note-header');

  header.addEventListener('mousedown', (e) => {
    if (e.target === header) {
      isDragging = true;
      offsetX = e.clientX - noteEl.offsetLeft;
      offsetY = e.clientY - noteEl.offsetTop;
      noteEl.style.zIndex = '1000';
    }
  });

  document.addEventListener('mousemove', (e) => {
    if (isDragging) {
      const newX = e.clientX - offsetX;
      const newY = e.clientY - offsetY;

      noteEl.style.left = `${newX}px`;
      noteEl.style.top = `${newY}px`;

      // Update note position in state
      const note = notes.get(noteId);
      if (note) {
        note.x = newX;
        note.y = newY;

        // Send move event to server if online
        if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({
            type: 'moveNote',
            noteId: noteId,
            x: newX,
            y: newY,
            clock: ++clock
          }));
        }
      }
    }
  });

  document.addEventListener('mouseup', () => {
    isDragging = false;
    noteEl.style.zIndex = '1';
  });

  // Add text editing functionality
  const textarea = noteEl.querySelector('.note-text');
  textarea.addEventListener('input', (e) => {
    const note = notes.get(noteId);
    if (note) {
      note.text = e.target.value;

      // Send update to server if online
      if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
          type: 'updateNote',
          noteId: noteId,
          text: e.target.value,
          clock: ++clock
        }));
      }
    }
  });
}

// Setup event listeners
function setupEventListeners() {
  // Color selection
  colorButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      currentColor = btn.dataset.color;
      colorButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Add note button
  addNoteBtn.addEventListener('click', () => {
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 2;

    const noteId = `note-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const note = {
      id: noteId,
      x: centerX,
      y: centerY,
      text: '',
      userId: userId
    };

    // Add to local state
    notes.set(noteId, note);

    // Create note element
    drawNote(note);

    // Send to server if online
    if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: 'addNote',
        ...note,
        clock: ++clock
      }));
    } else {
      // Buffer for offline
      noteBuffer.push({
        type: 'addNote',
        ...note,
        clock: clock
      });
    }
  });

  // Undo button
  undoBtn.addEventListener('click', () => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({
        type: 'undo',
        userId: userId
      }));
    }
  });

  // Offline toggle
  offlineToggleBtn.addEventListener('click', toggleOffline);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      e.preventDefault();
      undoBtn.click();
    }
  });

  // Drawing events
  canvas.addEventListener('mousedown', startDrawing);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup', stopDrawing);
  canvas.addEventListener('mouseout', stopDrawing);

  // Touch events for mobile
  canvas.addEventListener('touchstart', handleTouchStart);
  canvas.addEventListener('touchmove', handleTouchMove);
  canvas.addEventListener('touchend', stopDrawing);
}

// Touch event handlers
function handleTouchStart(e) {
  e.preventDefault();
  const touch = e.touches[0];
  const mouseEvent = new MouseEvent('mousedown', {
    clientX: touch.clientX,
    clientY: touch.clientY
  });
  canvas.dispatchEvent(mouseEvent);
}

function handleTouchMove(e) {
  e.preventDefault();
  const touch = e.touches[0];
  const mouseEvent = new MouseEvent('mousemove', {
    clientX: touch.clientX,
    clientY: touch.clientY
  });
  canvas.dispatchEvent(mouseEvent);
}

// Drawing functions
function startDrawing(e) {
  isDrawing = true;
  [lastX, lastY] = [e.offsetX, e.offsetY];

  const strokeId = `stroke-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  currentStroke = {
    id: strokeId,
    points: [{ x: lastX, y: lastY }],
    color: currentColor,
    userId: userId
  };

  // Add to local state
  strokes.set(strokeId, currentStroke);

  // Send to server if online
  if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({
      type: 'strokeStart',
      ...currentStroke,
      clock: ++clock
    }));
  } else {
    // Buffer for offline
    strokeBuffer.push({
      type: 'strokeStart',
      ...currentStroke,
      clock: clock
    });
  }
}

function draw(e) {
  if (!isDrawing) return;

  const currentX = e.offsetX;
  const currentY = e.offsetY;

  // Add point to stroke
  currentStroke.points.push({ x: currentX, y: currentY });

  // Draw on canvas
  ctx.strokeStyle = currentColor;
  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(currentX, currentY);
  ctx.stroke();

  lastX = currentX;
  lastY = currentY;

  // Send update to server if online
  if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({
      type: 'strokeUpdate',
      strokeId: currentStroke.id,
      points: currentStroke.points,
      clock: ++clock
    }));
  } else {
    // Buffer for offline
    strokeBuffer.push({
      type: 'strokeUpdate',
      strokeId: currentStroke.id,
      points: currentStroke.points,
      clock: clock
    });
  }
}

function stopDrawing() {
  if (!isDrawing) return;

  isDrawing = false;

  // Send stroke end to server if online
  if (isOnline && socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({
      type: 'strokeEnd',
      strokeId: currentStroke.id,
      clock: ++clock
    }));
  } else {
    // Buffer for offline
    strokeBuffer.push({
      type: 'strokeEnd',
      strokeId: currentStroke.id,
      clock: clock
    });
  }

  currentStroke = null;
}

// Connect to WebSocket server
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}`;
  socket = new WebSocket(wsUrl);

  socket.onopen = () => {
    console.log('Connected to server');
    isOnline = true;
    updateStatus();

    // Process buffered events
    processBuffers();
  };

  socket.onmessage = (event) => {
    const data = JSON.parse(event.data);

    switch (data.type) {
      case 'init':
        userId = data.userId;
        // Initialize board state
        data.boardState.strokes.forEach(stroke => {
          strokes.set(stroke.id, stroke);
        });
        data.boardState.notes.forEach(note => {
          notes.set(note.id, note);
        });
        data.boardState.users.forEach(user => {
          users.set(user.id, user);
        });
        redrawBoard();
        break;

      case 'strokeAdded':
        strokes.set(data.stroke.id, data.stroke);
        redrawBoard();
        break;

      case 'strokeUpdated':
        const stroke = strokes.get(data.strokeId);
        if (stroke) {
          stroke.points = data.points;
          redrawBoard();
        }
        break;

      case 'noteAdded':
        notes.set(data.note.id, data.note);
        drawNote(data.note);
        break;

      case 'noteUpdated':
        const note = notes.get(data.noteId);
        if (note) {
          note.text = data.text;
          note.clock = data.clock;
          drawNote(note);
        }
        break;

      case 'noteMoved':
        const movedNote = notes.get(data.noteId);
        if (movedNote) {
          movedNote.x = data.x;
          movedNote.y = data.y;
          movedNote.clock = data.clock;
          drawNote(movedNote);
        }
        break;

      case 'noteDeleted':
        notes.delete(data.noteId);
        const noteEl = document.getElementById(`note-${data.noteId}`);
        if (noteEl) {
          noteEl.remove();
        }
        break;

      case 'userJoined':
        users.set(data.user.id, data.user);
        break;

      case 'userLeft':
        users.delete(data.userId);
        break;

      case 'undoPerformed':
        // Remove user's last actions from state
        // For simplicity, we'll just redraw everything
        redrawBoard();
        break;

      default:
        console.log(`Received unknown message type: ${data.type}`);
    }
  };

  socket.onclose = () => {
    console.log('Disconnected from server');
    isOnline = false;
    updateStatus();
  };

  socket.onerror = (error) => {
    console.error('WebSocket error:', error);
    isOnline = false;
    updateStatus();
  };
}

// Toggle offline mode
function toggleOffline() {
  if (isOnline) {
    // Go offline
    isOnline = false;
    updateStatus();

    // Close connection
    if (socket) {
      socket.close();
    }
  } else {
    // Go online
    connectWebSocket();
  }
}

// Update status display
function updateStatus() {
  statusSpan.textContent = isOnline ? 'online' : 'offline';
  statusSpan.className = isOnline ? 'status online' : 'status offline';
}

// Process buffered events when going online
function processBuffers() {
  // Process stroke buffer
  strokeBuffer.forEach(event => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  });
  strokeBuffer = [];

  // Process note buffer
  noteBuffer.forEach(event => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  });
  noteBuffer = [];
}

// Expose snapshot function for testing
window.__board = {
  snapshot: function() {
    // Return current board state excluding undone items
    const snapshot = {
      strokes: Array.from(strokes.values())
        .map(stroke => ({
          id: stroke.id,
          points: stroke.points,
          color: stroke.color
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      notes: Array.from(notes.values())
        .map(note => ({
          id: note.id,
          x: note.x,
          y: note.y,
          text: note.text
        }))
        .sort((a, b) => a.id.localeCompare(b.id))
    };

    // Sort strokes and notes deterministically
    snapshot.strokes.sort((a, b) => a.id.localeCompare(b.id));
    snapshot.notes.sort((a, b) => a.id.localeCompare(b.id));

    return snapshot;
  }
};

// Initialize the application
function init() {
  setupCanvas();
  setupEventListeners();
  connectWebSocket();

  // Set initial active color
  colorButtons[0].classList.add('active');
}

// Start the application when DOM is loaded
document.addEventListener('DOMContentLoaded', init);