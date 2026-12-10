# Multiplayer Whiteboard - Test Plan

## Manual Testing Instructions

1. **Start the server**
   ```bash
   npm start
   ```

2. **Open browser windows**
   - Open http://localhost:3000 in at least 2 browser windows
   - Verify each window shows the same initial blank board

3. **Test drawing functionality**
   - Draw on one window
   - Verify the drawing appears on the other window in real-time
   - Test different colors
   - Test drawing while offline (toggle offline mode and draw)

4. **Test note functionality**
   - Click "Add Note" button in one window
   - Verify note appears in all windows
   - Drag notes around
   - Edit note text in one window
   - Verify text changes appear in all windows

5. **Test undo functionality**
   - Draw something in one window
   - Click undo button
   - Verify drawing disappears from that window only
   - Verify undo works correctly when offline

6. **Test offline functionality**
   - Toggle offline mode
   - Make changes (draw, add notes, edit text)
   - Toggle online mode
   - Verify all changes are synced and appear consistently

7. **Test persistence**
   - Make some changes
   - Stop the server (Ctrl+C)
   - Restart the server
   - Verify the board state is restored

## Expected Behavior

- All windows should show identical board state at all times
- Offline changes should queue and sync properly when reconnecting
- Undo should only affect the user who performed the action
- Notes should support concurrent editing
- All changes should persist across server restarts

## Snapshot Functionality

The client exposes `window.__board.snapshot()` which returns:
```javascript
{
  strokes: [...],
  notes: [{ id, x, y, text }]
}
```

Two windows are in sync when their snapshots are deep-equal.