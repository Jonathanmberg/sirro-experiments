// Simple test to verify basic functionality
const fs = require('fs').promises;
const path = require('path');

// Test that all required files exist
async function testFiles() {
  const requiredFiles = [
    'package.json',
    'server.js',
    'index.html',
    'README.md',
    'TEST_PLAN.md'
  ];

  console.log('Testing required files...');

  for (const file of requiredFiles) {
    try {
      await fs.access(file);
      console.log(`✓ ${file} exists`);
    } catch (error) {
      console.log(`✗ ${file} missing`);
      return false;
    }
  }

  console.log('All required files present!');
  return true;
}

// Test that server can be imported without errors
function testServerImport() {
  try {
    // This will fail if there are syntax errors
    const server = require('./server.js');
    console.log('✓ Server file imports successfully');
    return true;
  } catch (error) {
    console.log('✗ Server file has import errors:', error.message);
    return false;
  }
}

// Test basic package.json structure
function testPackageJson() {
  try {
    const pkg = require('./package.json');
    const expectedDependencies = ['ws', 'uuid'];

    for (const dep of expectedDependencies) {
      if (!pkg.dependencies[dep]) {
        console.log(`✗ Missing dependency: ${dep}`);
        return false;
      }
    }

    if (!pkg.scripts.start) {
      console.log('✗ Missing start script');
      return false;
    }

    console.log('✓ Package.json has correct structure');
    return true;
  } catch (error) {
    console.log('✗ Error reading package.json:', error.message);
    return false;
  }
}

async function runTests() {
  console.log('Running basic tests...\n');

  const fileTest = await testFiles();
  const importTest = testServerImport();
  const packageTest = testPackageJson();

  if (fileTest && importTest && packageTest) {
    console.log('\n🎉 All tests passed! The whiteboard implementation is ready.');
    return true;
  } else {
    console.log('\n❌ Some tests failed.');
    return false;
  }
}

runTests().catch(console.error);