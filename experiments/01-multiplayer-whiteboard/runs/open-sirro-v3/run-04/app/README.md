# Multiplayer Whiteboard

A real-time collaborative whiteboard that survives going offline. Multiple people can open the same board in their browsers and draw together. Anyone can drop offline, keep working, and come back - every window will end up showing exactly the same board.

## Features

1. **Freehand drawing** on a full-window `<canvas id="board">` with the mouse. Strokes are smooth lines.
2. **Colours**: four buttons with `data-color="#111111"`, `data-color="#e63946"`, `data-color="#1d70e0"` and `data-color="#2a9d4b"`. The chosen colour applies to new strokes.
3. **Sticky notes**: a button `[data-testid=add-note]` adds a note at the centre of the view. Each note is an element with class `note` and a `contenteditable` text area with class `note-text`. Notes can be dragged by their header (class `note-header`).
4. **Undo**: `[data-testid=undo]` (and Ctrl/Cmd+Z) undoes **your own** last action only, never someone else's.
5. **Presence**: each user gets a random name and colour. Other users' cursors show live on the board with their name.
6. **Offline toggle**: `[data-testid=offline-toggle]` closes the socket and keeps you working locally; pressing it again reconnects. `[data-testid=status]` shows the text `online` or `offline`.
7. **Late joiners** see the full current board straight away.
8. **Persistence**: the board survives a server restart (saving to a JSON file is fine).

## How Sync Works

This whiteboard implements a custom CRDT (Conflict-free Replicated Data Type) to ensure all clients converge to the same state regardless of when operations arrive.

### Core Principles

1. **Operations as State**: Instead of storing the board state directly, we store a sequence of operations that can be replayed to reconstruct the state.

2. **Lamport Timestamps**: Each operation is assigned a logical timestamp that ensures proper ordering even when operations arrive out-of-order.

3. **Merge Rules**:
   - **Strokes**: Each stroke is uniquely identified by its ID, so they never overwrite each other.
   - **Notes**: Position updates use Last-Write-Wins (LWW) with timestamp comparison to determine the latest position.
   - **Text**: Character-level operations form a tree structure (RGA - Register Graph Automaton) where characters are linked to their predecessors. This allows concurrent typing without conflicts.
   - **Visibility**: Undo operations are tracked separately with timestamps to ensure proper visibility state.

4. **Offline Handling**:
   - When offline, operations are queued locally
   - Upon reconnection, queued operations are sent to the server
   - Operations are applied in the correct order based on their timestamps
   - All clients converge to the same state after reconnection

5. **Character-Level Text Merging**:
   - Each character is assigned a unique identifier
   - Characters are linked to their predecessor character
   - Concurrent typing creates a tree structure that can be traversed in a deterministic order
   - Tombstone markers indicate deleted characters
   - The final text is reconstructed by walking the tree in pre-order

### Implementation Details

The core synchronization logic is implemented in `public/crdt.js` which defines the `BoardCRDT` class. The server in `server.js` manages WebSocket connections and broadcasts operations to all connected clients.

## Running the Application

1. Install dependencies: `npm install`
2. Start the server: `npm start` (or `PORT=3000 node server.js`)
3. Open `http://localhost:3000` in your browser

## Testing

Run the test suite with: `npm test`

The tests verify that:
- Concurrent offline typing in the same note merges character by character
- Both offline users typing at the same spot: no interleaving loss or duplication  
- Concurrent delete and insert operations
- Concurrent note moves: higher logical clock wins, ties broken by user ID
- Strokes never overwrite each other and undo hides only the target
- Random multi-client fuzz tests converge