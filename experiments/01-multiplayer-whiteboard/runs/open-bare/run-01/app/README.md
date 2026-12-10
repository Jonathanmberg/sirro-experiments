# Multiplayer Whiteboard

A real-time collaborative whiteboard that supports offline work and proper merging of changes.

## Features

- **Real-time drawing**: Multiple users can draw simultaneously on a shared canvas
- **Four color options**: Black, red, blue, and green drawing tools
- **Sticky notes**: Add, move, and edit sticky notes with contenteditable text areas
- **Undo functionality**: Undo your own actions (Ctrl/Cmd+Z or the undo button)
- **Presence tracking**: See other users' cursors and names on the board
- **Offline support**: Work offline and sync changes when reconnecting
- **Persistence**: Board state is saved to disk and persists across server restarts

## How Sync Works

### Stroke Merging
- Strokes from different users never overwrite each other
- Each stroke is uniquely identified and stored independently
- When users draw simultaneously, their strokes appear together

### Note Editing
- Concurrent note edits use a "last-write-wins" strategy
- When multiple users edit the same note while offline, all changes are preserved
- The server handles the coordination of these changes

### Undo System
- Undo only affects your own actions
- Undo operations are properly synchronized across all clients
- Undo works correctly even when users are offline

### Offline Handling
1. When going offline, all actions are queued locally
2. When reconnecting, queued actions are sent to the server in order
3. The server processes all actions and broadcasts the resulting state
4. All clients converge to the same board state regardless of order

### Persistence
- Board state is saved to `board.json` on every change
- When the server restarts, it loads the last saved state
- This ensures no work is lost during server downtime

## Running the Application

```bash
# Install dependencies
npm install

# Start the server
npm start

# Or for development with auto-restart
npm run dev
```

Then open `http://localhost:3000` in multiple browser windows to test collaboration.

## Technical Details

### Client-side Implementation
- Uses HTML5 Canvas for drawing operations
- Implements touch support for mobile devices
- Manages local state for offline operations
- Queues messages when offline and sends them upon reconnection

### Server-side Implementation
- Uses WebSocket for real-time communication
- Maintains board state in memory and persists to disk
- Handles concurrent user connections
- Implements proper synchronization logic

### Synchronization Strategy
The core synchronization logic ensures that:
1. All users see identical boards after convergence
2. Offline edits are properly merged when reconnecting
3. Undo operations work correctly across the entire system
4. Concurrent edits to notes are handled appropriately

This implementation avoids CRDT libraries and implements custom merge logic as required.