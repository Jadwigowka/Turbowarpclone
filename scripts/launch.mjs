import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const npm = isWindows ? 'npm.cmd' : 'npm';
const setupOnly = process.argv.includes('--setup-only');

const run = (command, args, label) => {
    console.log(`\n[TurboWarp setup] ${label}\n`);
    const result = spawnSync(command, args, {
        cwd: root,
        stdio: 'inherit',
        shell: isWindows
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
        throw new Error(`${label} failed with exit code ${result.status ?? 'unknown'}.`);
    }
};

const exists = async file => {
    try {
        await fs.access(path.join(root, file));
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
};

const hasFiles = async directory => {
    try {
        const entries = await fs.readdir(path.join(root, directory), {withFileTypes: true});
        for (const entry of entries) {
            if (entry.isFile()) return true;
            if (entry.isDirectory() && await hasFiles(path.join(directory, entry.name))) return true;
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    return false;
};

const newestSourceTime = async directory => {
    let newest = 0;
    const fullPath = path.join(root, directory);
    const entries = await fs.readdir(fullPath, {withFileTypes: true});
    for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const entryPath = path.join(fullPath, entry.name);
        if (entry.isDirectory()) {
            newest = Math.max(newest, await newestSourceTime(path.relative(root, entryPath)));
        } else if (/\.(jsx?|css|html|json)$/.test(entry.name)) {
            const stat = await fs.stat(entryPath);
            newest = Math.max(newest, stat.mtimeMs);
        }
    }
    return newest;
};

const main = async () => {
    if (Number(process.versions.node.split('.')[0]) < 24) {
        throw new Error('TurboWarp Studio requires Node.js 24 or newer. Install Node.js 24, then run npm start again.');
    }

    const lockPath = path.join(root, 'package-lock.json');
    const npmLockPath = path.join(root, 'node_modules', '.package-lock.json');
    let installDependencies = !(await exists('node_modules/electron/package.json')) ||
        !(await exists('node_modules/webpack/package.json')) ||
        !(await exists('node_modules/.package-lock.json'));

    if (!installDependencies) {
        const [projectLock, installedLock] = await Promise.all([fs.stat(lockPath), fs.stat(npmLockPath)]);
        installDependencies = projectLock.mtimeMs > installedLock.mtimeMs;
    }

    const dependenciesReinstalled = installDependencies;
    if (installDependencies) {
        run(npm, ['ci'], 'Installing locked npm dependencies');
    }

    const needsFetch = !(await exists('src-renderer/packager/standalone.html')) ||
        !(await hasFiles('dist-library-files')) ||
        !(await hasFiles('dist-extensions')) ||
        !(await hasFiles('dist-docs'));

    if (needsFetch || dependenciesReinstalled) {
        run(npm, ['run', 'fetch'], 'Preparing bundled libraries, extensions, packager, and documentation');
    }

    const outputs = [
        'dist-renderer-webpack/editor/gui/index.js',
        'dist-renderer-webpack/editor/addons/addons.js'
    ];
    let needsCompile = false;
    for (const output of outputs) {
        if (!(await exists(output))) {
            needsCompile = true;
            break;
        }
    }

    if (!needsCompile) {
        const outputTimes = await Promise.all(outputs.map(async output => (
            (await fs.stat(path.join(root, output))).mtimeMs
        )));
        const sourceTimes = await Promise.all([
            newestSourceTime('src-main'),
            newestSourceTime('src-renderer-webpack'),
            newestSourceTime('src-renderer'),
            newestSourceTime('src-preload')
        ]);
        const configTimes = await Promise.all(['package.json', 'package-lock.json', 'webpack.config.cjs'].map(async file => (
            (await fs.stat(path.join(root, file))).mtimeMs
        )));
        needsCompile = Math.max(...sourceTimes, ...configTimes) > Math.min(...outputTimes);
    }

    if (needsCompile) {
        run(npm, ['run', 'webpack:compile'], 'Compiling TurboWarp Studio');
    }

    console.log('\n[TurboWarp setup] Environment is ready.');
    if (!setupOnly) {
        run(npm, ['run', 'electron:start', '--', ...process.argv.slice(2).filter(arg => arg !== '--setup-only')], 'Starting TurboWarp Studio');
    }
};

main().catch(error => {
    console.error('\n[TurboWarp setup] ' + (error.message || error));
    process.exitCode = 1;
});
