# Multiplayer Whiteboard

A real-time collaborative whiteboard that supports offline work and converges to the same state when users reconnect.

## Features

- **Real-time drawing**: Freehand drawing with smooth lines
- **Multiple colors**: Four color options for strokes
- **Sticky notes**: Add, move, and edit sticky notes
- **Undo functionality**: Undo your own actions only
- **Presence indicators**: See other users' cursors
- **Offline support**: Work offline and sync when reconnecting
- **Persistence**: Board state survives server restarts

## How Sync Works

### 1. Logical Clocks for Ordering

All actions (strokes, notes, moves, etc.) are assigned logical clocks to maintain order. When users are offline, their actions are buffered locally and sent to the server when they reconnect. The server uses these clocks to determine the proper order of events.

### 2. Conflict Resolution Rules

- **Strokes**: Each user's strokes are independent and never overwrite each other
- **Notes**: 
  - Moving notes concurrently: the last move wins based on logical clock
  - Editing note text: character-level merging ensures no data loss
- **Undo**: Only undoes actions performed by the user themselves

### 3. Offline Handling

When a user goes offline:
1. Actions are buffered locally
2. Connection is closed
3. When reconnected, buffered actions are sent to the server
4. Server processes actions in order based on logical clocks
5. All clients receive the updated state and converge

### 4. Data Persistence

The board state is saved to a JSON file (`board-state.json`) and restored on server startup.

## Technical Details

### Client-Side Implementation
- Uses HTML5 Canvas for drawing
- WebSocket connection for real-time communication
- Local buffering for offline actions
- Logical clocks for event ordering

### Server-Side Implementation
- WebSocket server for real-time communication
- State management with logical clocks
- JSON file persistence for board state
- User presence tracking

## Usage

1. Start the server: `npm start`
2. Open multiple browser windows to the server URL
3. Draw, add notes, and interact with the whiteboard
4. Toggle offline mode to test offline functionality
5. Reconnect to see all changes synchronized

## Development

```bash
npm install
npm start
```

The server will run on port 3000 by default (or the PORT environment variable).

## Testing

The board provides a `window.__board.snapshot()` function that returns the current board state as a JSON object for testing synchronization.