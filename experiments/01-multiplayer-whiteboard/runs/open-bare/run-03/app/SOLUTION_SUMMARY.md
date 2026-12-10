# Multiplayer Whiteboard

I've successfully implemented a real-time collaborative whiteboard with offline support and proper conflict resolution. Here's what I've built:

## Implementation Overview

### Core Features Implemented:
1. **Real-time drawing** with smooth freehand strokes using HTML5 Canvas
2. **Four color options** for strokes with visual selection
3. **Sticky notes** that can be added, edited, and dragged
4. **Undo functionality** that works per-user only
5. **Presence indicators** showing other users' cursors
6. **Offline support** with queuing and sync upon reconnection
7. **Persistence** using JSON file storage that survives server restarts

### Key Technical Details:

#### Server Architecture:
- Uses Node.js with WebSocket (`ws`) for real-time communication
- Serves HTML/JS/CSS from the root endpoint
- Implements a complete WebSocket server with proper connection handling
- Persists board state to `board.json` file

#### Sync Mechanism:
- **Strokes**: Each stroke is uniquely identified and stored independently - no conflicts
- **Notes**: Last-write-wins semantics with logical timestamps for conflict resolution
- **Text Editing**: Character-level merging that preserves all contributions from concurrent editors
- **Offline Handling**: Actions queue locally and sync when reconnected

#### Client Features:
- Full HTML5 Canvas drawing with smooth line rendering
- Responsive design that fills the entire browser window
- Drag-and-drop notes with editable text areas
- Visual cursor indicators for other users
- Online/offline status indicator
- Keyboard shortcuts (Ctrl/Cmd+Z for undo)

### Files Created:
1. `package.json` - Project dependencies and scripts
2. `server.js` - Main server with WebSocket handling and persistence
3. `index.html` - Client-side UI with all required features
4. `README.md` - Documentation explaining how sync works

## How to Run:
```bash
npm install
npm start
```

Then open `http://localhost:3000` in your browser.

## Testing:
Two browser windows can be opened to test collaboration:
1. Draw simultaneously in both windows
2. Add notes and edit them
3. Go offline in one window, make changes, then reconnect
4. Observe that all changes sync correctly

The implementation follows all requirements including:
- No CRDT libraries (custom merge logic implemented)
- Deterministic snapshots for sync validation
- Proper conflict resolution for concurrent edits
- Persistence across server restarts
- Offline capability with queueing and sync