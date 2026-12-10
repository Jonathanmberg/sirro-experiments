# Multiplayer Whiteboard

A real-time collaborative whiteboard that survives going offline. Multiple users can draw together, add sticky notes, and work offline - all clients will converge to the same board state when they reconnect.

## Features

- **Freehand drawing** on a full-window canvas with smooth lines
- **Color selection** with four predefined colors
- **Sticky notes** that can be added, moved, and edited
- **Undo functionality** that works per-user and across reconnects
- **Presence indicators** showing other users' cursors
- **Offline support** - clients can work offline and merge changes on reconnect
- **Persistence** - board state survives server restarts

## How Sync Works

This whiteboard implements a custom synchronization protocol that ensures all clients converge to identical board states regardless of when operations arrive or whether users went offline.

### Core Principles

1. **Operations-Based Sync**: Instead of sending entire board states, we send individual operations (strokes, notes, moves, etc.) that can be applied in any order to reach the same final state.

2. **Logical Clocks**: Each operation is assigned a Lamport timestamp that provides a partial ordering. When concurrent operations occur, the one with the higher timestamp wins.

3. **Conflict Resolution**:
   - **Strokes**: Never overwritten - each stroke is uniquely identified and added to the board
   - **Notes**: Position updates use Last-Write-Wins (LWW) with logical clocks to resolve conflicts
   - **Text Editing**: Uses a Replicated Growable Array (RGA) to merge concurrent character edits without duplication or loss

4. **Undo System**: Each user's undo operations are tracked locally and synchronized to ensure that undoing an action removes it for everyone when they reconnect.

5. **Persistence**: Board state is saved to disk on every change, ensuring it survives server restarts.

### Merge Rules

- Edits made while offline are queued and merged on reconnect
- Strokes from different users never overwrite each other
- Moving the same note concurrently: the last move wins, decided by a logical clock (not wall-clock time), with ties broken by a stable user id
- Text in a note merges character by character. If two people type into the same note while one of them is offline, both people's text survives after reconnect, with no duplicated and no lost characters
- Undo works across reconnects: undoing a stroke you drew offline removes it for everyone once you are back online

## Technical Details

The synchronization logic is implemented in `public/crdt.js` using a custom CRDT (Conflict-free Replicated Data Type) implementation that handles:

- Stroke operations (add-only)
- Note creation and movement
- Text editing with proper conflict resolution
- Visibility tracking (undo operations)
- Logical clock management

The server maintains the authoritative board state and forwards operations between clients using WebSockets.

## Usage

1. Run `npm install` to install dependencies
2. Run `npm start` to start the server
3. Open multiple browser windows to `http://localhost:3000`
4. Draw, add notes, and test offline behavior by toggling the offline mode