// Simple test to verify the basic functionality
const fs = require('fs').promises;
const path = require('path');

// Test that all required files exist
async function testFiles() {
  const requiredFiles = [
    'package.json',
    'server.js',
    'index.html',
    'README.md'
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

  console.log('All required files present.');
  return true;
}

// Test package.json dependencies
async function testDependencies() {
  try {
    const packageJson = await fs.readFile('package.json', 'utf8');
    const pkg = JSON.parse(packageJson);

    const expectedDeps = ['ws'];
    const expectedDevDeps = ['nodemon'];

    let allGood = true;

    for (const dep of expectedDeps) {
      if (!pkg.dependencies || !pkg.dependencies[dep]) {
        console.log(`✗ Missing dependency: ${dep}`);
        allGood = false;
      } else {
        console.log(`✓ Dependency ${dep}: ${pkg.dependencies[dep]}`);
      }
    }

    for (const dep of expectedDevDeps) {
      if (!pkg.devDependencies || !pkg.devDependencies[dep]) {
        console.log(`✗ Missing dev dependency: ${dep}`);
        allGood = false;
      } else {
        console.log(`✓ Dev dependency ${dep}: ${pkg.devDependencies[dep]}`);
      }
    }

    return allGood;
  } catch (error) {
    console.error('Error reading package.json:', error);
    return false;
  }
}

// Main test runner
async function runTests() {
  console.log('Running tests...\n');

  const filesOk = await testFiles();
  console.log('');

  const depsOk = await testDependencies();
  console.log('');

  if (filesOk && depsOk) {
    console.log('🎉 All tests passed!');
    return true;
  } else {
    console.log('❌ Some tests failed.');
    return false;
  }
}

runTests().catch(console.error);