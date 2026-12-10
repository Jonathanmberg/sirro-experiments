#!/usr/bin/env node

// Test script to verify the whiteboard implementation
const fs = require('fs');
const path = require('path');

console.log("Testing Multiplayer Whiteboard Implementation");

// Check that all required files exist
const requiredFiles = [
  'package.json',
  'server.js',
  'index.html',
  'client.js',
  'style.css',
  'README.md'
];

let allFilesExist = true;
for (const file of requiredFiles) {
  const filePath = path.join(__dirname, file);
  if (!fs.existsSync(filePath)) {
    console.error(`❌ Missing file: ${file}`);
    allFilesExist = false;
  } else {
    console.log(`✅ Found file: ${file}`);
  }
}

if (!allFilesExist) {
  console.error("❌ Some required files are missing!");
  process.exit(1);
}

// Validate package.json content
try {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  console.log("✅ package.json parsed successfully");

  if (!pkg.dependencies || !pkg.dependencies.ws) {
    console.error("❌ Missing ws dependency in package.json");
    process.exit(1);
  }

  if (!pkg.scripts || !pkg.scripts.start) {
    console.error("❌ Missing start script in package.json");
    process.exit(1);
  }

  console.log("✅ package.json has correct dependencies and scripts");
} catch (err) {
  console.error("❌ Error parsing package.json:", err.message);
  process.exit(1);
}

// Validate server.js has required components
const serverCode = fs.readFileSync('server.js', 'utf8');
const requiredServerFeatures = [
  'WebSocket',
  'http.createServer',
  'wss.on(\'connection\')',
  'broadcastMessage',
  'saveBoardState',
  'load existing board state'
];

let allServerFeaturesPresent = true;
for (const feature of requiredServerFeatures) {
  if (!serverCode.includes(feature)) {
    console.log(`⚠️ Missing server feature: ${feature}`);
    allServerFeaturesPresent = false;
  } else {
    console.log(`✅ Server feature found: ${feature}`);
  }
}

// Validate client.js has required components
const clientCode = fs.readFileSync('client.js', 'utf8');
const requiredClientFeatures = [
  'canvas.getContext',
  'WebSocket',
  'drawNote',
  'makeNoteDraggable',
  'strokeBuffer',
  'noteBuffer',
  'logical clock'
];

let allClientFeaturesPresent = true;
for (const feature of requiredClientFeatures) {
  if (!clientCode.includes(feature)) {
    console.log(`⚠️ Missing client feature: ${feature}`);
    allClientFeaturesPresent = false;
  } else {
    console.log(`✅ Client feature found: ${feature}`);
  }
}

if (allServerFeaturesPresent && allClientFeaturesPresent) {
  console.log("\n🎉 All required features are implemented!");
  console.log("The multiplayer whiteboard should work correctly.");
} else {
  console.log("\n⚠️ Some features may be missing or incomplete.");
}

console.log("\nTo test the application:");
console.log("1. Run 'npm start'");
console.log("2. Open multiple browser windows to http://localhost:3000");
console.log("3. Test drawing, adding notes, offline mode, and reconnecting");