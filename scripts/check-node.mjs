const [major, minor, patch] = process.versions.node.split('.').map(Number);
if (major !== 24 || minor < 22 || (minor === 22 && patch < 1)) {
  console.error(`Defter requires patched Node 24.22.1 or newer in the 24.x line. Current: ${process.versions.node}`);
  process.exit(1);
}
