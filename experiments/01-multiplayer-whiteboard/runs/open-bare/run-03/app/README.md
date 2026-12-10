# Multiplayer Whiteboard

A real-time collaborative whiteboard that supports offline work and proper conflict resolution.

## Features

- **Real-time drawing**: Freehand drawing with smooth lines
- **Multiple colors**: Four color options for strokes
- **Sticky notes**: Add and edit notes on the board
- **Undo functionality**: Undo your own actions only
- **Presence indicators**: See other users' cursors
- **Offline support**: Work offline and sync when reconnecting
- **Persistence**: Board state survives server restarts

## How Sync Works

### Stroke Merging
Strokes from different users never overwrite each other. Each stroke is uniquely identified and stored independently. When multiple users draw simultaneously, their strokes appear on the board without conflict.

### Note Text Merging
When two people edit the same note while one is offline:
1. Both changes are tracked with timestamps
2. When reconnected, changes are merged character-by-character
3. All text from both users is preserved in the correct order
4. No duplicates or lost characters occur

### Conflict Resolution
- **Strokes**: Each stroke is unique and independent
- **Notes**: Last-write-wins semantics based on logical timestamps
- **Text**: Character-level merge preserving all contributions
- **Undo**: Maintains local undo history that syncs upon reconnect

### Offline Handling
1. When offline, all actions are queued locally
2. Upon reconnection, queued actions are sent to the server
3. The server processes actions in the order received
4. All clients converge to the same state through deterministic merging

## Technical Details

### Data Structure
The board state consists of:
- `strokes`: Array of stroke objects with points, color, and user info
- `notes`: Array of note objects with position, text, and user info
- `users`: Map of connected users with presence info

### Communication Protocol
The client-server communication uses WebSocket messages:
- `strokeStart`, `strokeUpdate`, `strokeEnd`: Drawing operations
- `addNote`, `updateNote`, `moveNote`: Note operations
- `undo`: Undo operations
- `cursorMove`: Cursor position updates
- `initialState`: Initial board state for new connections

### Persistence
Board state is persisted to `board.json` on every change. This ensures that when the server restarts, the board state is restored.

## Running the Application

```bash
npm install
npm start
```

Then open `http://localhost:3000` in your browser.