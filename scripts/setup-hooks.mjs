// Runs on `npm install` (the "prepare" script): turns on the git hooks in .githooks and makes sure gitleaks, the secret scanner
// used by the pre-commit hook, is available. It never fails the install: if anything goes wrong it only says what to do.
//   gitleaks already on the PATH -> used as it is
//   otherwise                    -> the pinned release for this system (macOS, Linux, Windows) is downloaded into .tools/ (git-ignored)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const VERSION = '8.30.1';
const root = join(import.meta.dirname, '..');
const win = process.platform === 'win32';
const tools = join(root, '.tools');
const binary = join(tools, win ? 'gitleaks.exe' : 'gitleaks');

const git = (args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
const has = (cmd, args = ['version']) => {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

// No git (Docker image builds) or a CI machine: nothing to set up.
try {
  git(['rev-parse', '--git-dir']);
} catch {
  process.exit(0);
}
if (process.env.CI) process.exit(0);

git(['config', 'core.hooksPath', '.githooks']);

async function install() {
  const os = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform];
  const arch = { x64: 'x64', arm64: 'arm64', ia32: 'x32' }[process.arch];
  if (!os || !arch) throw new Error(`no gitleaks build for ${process.platform}/${process.arch}`);
  const file = `gitleaks_${VERSION}_${os}_${arch}.${win ? 'zip' : 'tar.gz'}`;
  const base = `https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}`;
  const get = async (name) => {
    const response = await fetch(`${base}/${name}`);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };

  const [archive, sums] = await Promise.all([get(file), get(`gitleaks_${VERSION}_checksums.txt`)]);
  const expected = sums
    .toString()
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .find(([, name]) => name === file)?.[0];
  if (!expected || createHash('sha256').update(archive).digest('hex') !== expected)
    throw new Error('the download did not match its published checksum');

  const tmp = mkdtempSync(join(tmpdir(), 'gitleaks-'));
  try {
    writeFileSync(join(tmp, file), archive);
    mkdirSync(tools, { recursive: true });
    // tar ships with macOS, Linux and Windows 10+, and reads zip files on Windows
    execFileSync('tar', ['-xf', join(tmp, file), '-C', tools, win ? 'gitleaks.exe' : 'gitleaks'], {
      stdio: 'pipe',
    });
    if (!win) chmodSync(binary, 0o755);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (!has('gitleaks') && !(existsSync(binary) && has(binary))) {
  console.log(`Setting up gitleaks ${VERSION} (secret scan before each commit)…`);
  try {
    await install();
    console.log('  gitleaks installed in .tools/');
  } catch (error) {
    console.warn(
      `  Could not install gitleaks automatically (${error.message}).\n` +
        '  Install it yourself: macOS "brew install gitleaks", Ubuntu "sudo snap install gitleaks" or the release from\n' +
        '  https://github.com/gitleaks/gitleaks/releases, Windows "winget install gitleaks.gitleaks".',
    );
  }
}
