const fs = require('fs');
const path = require('path');

// 1. Patch Expo CLI multiplatform watcher
const expoTarget = path.resolve(
  __dirname,
  '../node_modules/@expo/cli/build/src/start/server/metro/withMetroMultiPlatform.js'
);

if (fs.existsSync(expoTarget)) {
  let content = fs.readFileSync(expoTarget, 'utf8');
  if (content.includes('metro-runtime/package.json"), "../.."')) {
    content = content.replace(
      'metro-runtime/package.json"), "../.."',
      'metro-runtime/package.json"), ".."'
    );
    fs.writeFileSync(expoTarget, content, 'utf8');
    console.log('✅ Patched @expo/cli withMetroMultiPlatform to prevent EMFILE watcher overflow.');
  }
}

// 2. Patch Metro File Map NodeWatcher to avoid attaching fs.watch to 10,000 node_modules directories on macOS
const nodeWatcherTarget = path.resolve(
  __dirname,
  '../node_modules/metro-file-map/src/watchers/NodeWatcher.js'
);

if (fs.existsSync(nodeWatcherTarget)) {
  let content = fs.readFileSync(nodeWatcherTarget, 'utf8');
  const targetPattern = `  _watchdir = (dir) => {
    if (this.watched[dir]) {
      return false;
    }
    const watcher = fs.watch(
      dir,
      {
        persistent: true,
      },
      (event, filename) => this._normalizeChange(dir, event, filename)
    );
    this.watched[dir] = watcher;
    watcher.on("error", this._checkedEmitError);
    if (this.root !== dir) {
      this._register(dir, "d");
    }
    return true;
  };`;

  const replacement = `  _watchdir = (dir) => {
    if (this.root !== dir) {
      this._register(dir, "d");
    }
    if (this.watched[dir] || dir.includes('/node_modules')) {
      return false;
    }
    try {
      const watcher = fs.watch(
        dir,
        {
          persistent: true,
        },
        (event, filename) => this._normalizeChange(dir, event, filename)
      );
      this.watched[dir] = watcher;
      watcher.on("error", this._checkedEmitError);
      return true;
    } catch (e) {
      if (e.code === 'EMFILE') return false;
      throw e;
    }
  };`;

  if (content.includes(targetPattern)) {
    content = content.replace(targetPattern, replacement);
    fs.writeFileSync(nodeWatcherTarget, content, 'utf8');
    console.log('✅ Patched metro-file-map NodeWatcher to protect against EMFILE in monorepo.');
  }
}
