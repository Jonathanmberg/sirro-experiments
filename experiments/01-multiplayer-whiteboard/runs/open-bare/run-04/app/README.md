# Multiplayer Whiteboard

A real-time collaborative whiteboard that supports offline work and converges to the same state across all clients.

## Features

- **Freehand drawing** with smooth lines
- **Four color options** for drawing
- **Sticky notes** that can be added, moved, and edited
- **Undo functionality** that only affects your own actions
- **Presence indicators** showing other users' cursors
- **Offline support** - work locally when disconnected, sync when reconnecting
- **Persistence** - board state survives server restarts

## How Sync Works

### Stroke Merging
- Strokes from different users never overwrite each other
- Each stroke is uniquely identified and stored independently
- All clients receive and display all strokes from all users

### Note Operations
- **Moves**: Last move wins based on logical clock timestamps
- **Edits**: Character-level merging ensures all text is preserved
- **Adds**: New notes are created and distributed to all clients

### Conflict Resolution
- Uses a logical clock to determine operation order
- Tie-breaking is done by stable user ID
- All clients maintain the same logical clock sequence

### Offline Handling
- When offline, actions are queued locally
- Upon reconnection, queued actions are sent to the server
- The server processes actions in the order they were received
- All clients receive the same sequence of actions

### Persistence
- Board state is saved to `board.json` every 5 seconds
- On startup, the server loads the last saved state
- This ensures continuity across server restarts

## Technical Details

### Architecture
- Server: Node.js with WebSocket (`ws`) library
- Client: Pure HTML, CSS, and JavaScript (no build step)
- Communication: JSON over WebSocket connections

### Data Structure
Each action is represented as a JSON object with:
- `type`: The action type (stroke, note-add, note-move, note-edit, undo)
- `id`: Unique identifier for the action
- `clock`: Logical clock timestamp for ordering
- Additional fields depending on the action type

### Implementation
- Strokes are drawn directly on canvas for immediate feedback
- Notes are rendered as DOM elements with drag-and-drop functionality
- Presence indicators show other users' cursors with names
- Undo functionality is handled client-side for immediate feedback

## Usage

1. Start the server: `npm start`
2. Open multiple browser windows to `http://localhost:3000`
3. Draw, add notes, and interact with the board
4. Toggle offline mode to test local work
5. Reconnect to see all changes sync correctly

## Development

### Setup
```bash
npm install
npm start
```

### Testing
The board exposes a `snapshot()` function for testing:
```javascript
// In browser console
window.__board.snapshot()
```

This returns a deterministic representation of the board state that can be compared between clients to ensure synchronization.