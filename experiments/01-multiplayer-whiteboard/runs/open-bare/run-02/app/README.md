# Multiplayer Whiteboard

A live collaborative whiteboard that supports offline work and proper synchronization. Multiple users can draw together, add sticky notes, and work offline while maintaining consistency when they reconnect.

## Features

- **Real-time Drawing**: Freehand drawing with smooth lines
- **Color Selection**: Four predefined colors for strokes
- **Sticky Notes**: Add, drag, and edit notes
- **Undo Functionality**: Undo your own actions only
- **Presence Indicators**: See other users' cursors in real-time
- **Offline Support**: Work offline and sync when reconnecting
- **Persistence**: Board state survives server restarts

## How Synchronization Works

### Stroke Merging
- Each stroke is assigned a logical clock value upon creation
- Strokes from different users are never overwritten
- Strokes are drawn in order based on their logical clock values

### Note Management
- Notes are identified by unique IDs
- Concurrent moves are resolved using logical clocks
- Last move wins, with ties broken by stable user IDs

### Text Editing
- Note text is handled character-by-character
- Concurrent edits are merged using logical clocks
- Both users' text survives after reconnection

### Offline Handling
- When offline, all actions are queued locally
- Upon reconnection, queued actions are sent to the server
- The server ensures all clients converge to identical board states

### Undo System
- Undo operations are local to each user
- When reconnecting, undo operations are synchronized correctly
- Strokes removed by undo are removed for all users

## Technical Details

### Architecture
- **Server**: Node.js with WebSocket support using the `ws` package
- **Client**: Pure HTML/CSS/JavaScript with no build step
- **Persistence**: Board state stored in JSON file (`board.json`)

### Message Types
- `stroke`: New drawing stroke
- `note-add`: New note added
- `note-move`: Note moved
- `note-edit`: Note text updated
- `undo`: Undo operation
- `cursor`: Cursor position updates
- `init`: Initial board state

### Logical Clock
Each operation is assigned a logical clock value to ensure deterministic ordering regardless of when messages arrive.

## Running the Application

1. Install dependencies:
   ```
   npm install
   ```

2. Start the server:
   ```
   npm start
   ```

3. Open your browser to `http://localhost:3001`

## Testing

1. Open multiple browser windows to `http://localhost:3000`
2. Draw in different colors
3. Add notes and move them around
4. Test offline mode by clicking "Toggle Offline"
5. Verify that all clients stay in sync when reconnecting