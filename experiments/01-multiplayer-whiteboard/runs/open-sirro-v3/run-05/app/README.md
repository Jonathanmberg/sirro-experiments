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

This whiteboard implements a custom CRDT (Conflict-free Replicated Data Type) algorithm to ensure that all clients converge to the same state regardless of when operations arrive or whether they were performed offline.

### Key Components

1. **Logical Clocks**: Operations are timestamped with Lamport timestamps to establish a partial order of events.

2. **Merge Rules**:
   - Strokes from different users never overwrite each other (they're add-only)
   - Moving the same note concurrently: the last move wins, decided by a logical clock (not wall-clock time), with ties broken by a stable user id
   - Text in a note merges character by character using a Replicated Growable Array (RGA) data structure
   - Undo works across reconnects: undoing a stroke you drew offline removes it for everyone once you are back online

3. **Operation Commutation**: The core of the system is that operations can be applied in any order and still produce the same result, ensuring convergence.

### Technical Details

- All operations are serialized and sent over WebSockets
- Operations are stored in a Map with unique IDs to prevent duplicates
- The board state is represented as a set of operations that can be replayed
- When offline, operations are queued and applied upon reconnect
- The CRDT implementation handles all the complex merging logic internally

## Running the Application

1. Install dependencies: `npm install`
2. Start the server: `npm start`
3. Open `http://localhost:3000` in multiple browser windows to test collaboration