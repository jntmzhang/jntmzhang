import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, '..', '..');
const stateFile = path.resolve(__dirname, '..', '.username-state.json');

const username = process.argv[2]?.trim();
const customEmail = process.argv[3]?.trim();

if (!username || !/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(username)) {
  console.error('Usage: node scripts/setup-github.mjs <your-github-username> [your-git-email]');
  console.error('Example: node scripts/setup-github.mjs octocat');
  process.exit(1);
}

const email = customEmail || `${username}@users.noreply.github.com`;

let previousUsername = 'your-username';
if (existsSync(stateFile)) {
  try {
    const prev = JSON.parse(await readFile(stateFile, 'utf8'));
    if (prev?.username) previousUsername = prev.username;
  } catch {
    // Keep default placeholder
  }
}

const REPOS = [
  {
    dir: path.join(workspaceRoot, 'devsweep'),
    repoName: 'devsweep',
    files: ['README.md', 'README.zh-CN.md'],
    hasPackageJson: true,
  },
  {
    dir: path.join(workspaceRoot, 'cleanclip-md'),
    repoName: 'cleanclip-md',
    files: ['README.md', 'README.zh-CN.md'],
    hasPackageJson: true,
  },
  {
    dir: path.join(workspaceRoot, 'devsnap'),
    repoName: 'devsnap',
    files: ['README.md', 'README.zh-CN.md'],
    hasPackageJson: true,
    homepage: `https://${username}.github.io/devsnap/`,
  },
  {
    dir: path.join(workspaceRoot, 'github-profile'),
    repoName: username, // GitHub special profile repo MUST match <username>/<username>
    files: [
      'README.md',
      'README.zh-CN.md',
      'assets/hero-banner.svg',
      'assets/card-devsweep.svg',
      'assets/card-cleanclip.svg',
      'assets/card-devsnap.svg',
    ],
    hasPackageJson: false,
  },
];

for (const repo of REPOS) {
  if (!existsSync(repo.dir)) {
    console.warn(`Skipping missing directory: ${repo.dir}`);
    continue;
  }

  // 1. Replace placeholder username across docs & SVG badges
  for (const relFile of repo.files) {
    const target = path.join(repo.dir, relFile);
    if (!existsSync(target)) continue;
    let content = await readFile(target, 'utf8');
    content = content.replaceAll('your-username', username);
    if (previousUsername !== 'your-username' && previousUsername !== username) {
      content = content.replaceAll(previousUsername, username);
    }
    await writeFile(target, content, 'utf8');
  }

  // 2. Enrich package.json with repository / homepage / bugs links
  if (repo.hasPackageJson) {
    const pkgPath = path.join(repo.dir, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
      const repoUrl = `https://github.com/${username}/${repo.repoName}`;
      pkg.author = username;
      pkg.homepage = repo.homepage || `${repoUrl}#readme`;
      pkg.repository = {
        type: 'git',
        url: `git+${repoUrl}.git`,
      };
      pkg.bugs = {
        url: `${repoUrl}/issues`,
      };
      await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    }
  }

  // 3. Configure Git author, remote origin, and commit updates
  const remoteUrl = `https://github.com/${username}/${repo.repoName}.git`;
  execFileSync('git', ['config', 'user.name', username], { cwd: repo.dir });
  execFileSync('git', ['config', 'user.email', email], { cwd: repo.dir });

  try {
    execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repo.dir, stdio: 'ignore' });
    execFileSync('git', ['remote', 'set-url', 'origin', remoteUrl], { cwd: repo.dir });
  } catch {
    execFileSync('git', ['remote', 'add', 'origin', remoteUrl], { cwd: repo.dir });
  }

  execFileSync('git', ['add', '.'], { cwd: repo.dir });
  const status = execFileSync('git', ['status', '--porcelain'], {
    cwd: repo.dir,
    encoding: 'utf8',
  }).trim();

  if (status) {
    execFileSync(
      'git',
      ['commit', '--amend', '--reset-author', '--no-edit'],
      { cwd: repo.dir },
    );
  } else {
    execFileSync(
      'git',
      ['commit', '--amend', '--reset-author', '--no-edit'],
      { cwd: repo.dir },
    );
  }

  console.log(`✔ Configured ${path.basename(repo.dir)} -> ${remoteUrl}`);
}

await writeFile(stateFile, JSON.stringify({ username, email }, null, 2), 'utf8');

// 4. Generate 1-click PowerShell batch push script at workspace root
const pushScriptPath = path.join(workspaceRoot, 'push-all-to-github.ps1');
const psContent = `# Batch push all 4 repositories to GitHub (${username})
# Before running, create these 4 empty repositories on https://github.com/new (WITHOUT README):
#   1. ${username}        (Public - unlocks your special GitHub Profile homepage!)
#   2. devsweep
#   3. cleanclip-md
#   4. devsnap

$repos = @(
  "${path.join(workspaceRoot, 'devsweep')}",
  "${path.join(workspaceRoot, 'cleanclip-md')}",
  "${path.join(workspaceRoot, 'devsnap')}",
  "${path.join(workspaceRoot, 'github-profile')}"
)

foreach ($dir in $repos) {
  Write-Host "\`n🚀 Pushing $dir ..." -ForegroundColor Cyan
  Set-Location $dir
  git push -u origin main
  if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Push failed for $dir. Make sure the empty repo exists on GitHub and you are signed in." -ForegroundColor Red
    exit $LASTEXITCODE
  }
}

Write-Host "\`n✨ All 4 repositories are live on https://github.com/${username} !" -ForegroundColor Green
`;

await writeFile(pushScriptPath, psContent, 'utf8');
console.log(`\n✨ Generated one-click batch push script: ${pushScriptPath}`);
