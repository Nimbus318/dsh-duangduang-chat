import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./', import.meta.url))

function isCliEntry(metaUrl) {
  if (!process.argv[1]) return false
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(metaUrl))
  } catch {
    return false
  }
}

function resolveNpmCli() {
  const envExec = process.env.npm_execpath
  if (envExec && existsSync(envExec) && /\.(?:c|m)?js$/i.test(envExec)) return envExec
  const execDir = dirname(process.execPath)
  const candidates = [
    join(execDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    resolve(execDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ]
  if (process.platform === 'win32') {
    try {
      const found = execFileSync('where.exe', ['npm'], { encoding: 'utf8' }).split(/\r?\n/u).map(s => s.trim()).filter(Boolean)
      for (const binPath of found) {
        const binDir = dirname(binPath)
        candidates.push(
          join(binDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
          resolve(binDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
        )
      }
    } catch {}
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return ''
}

export function parseGithubRepoSlug(repoUrl) {
  const normalized = String(repoUrl || '').trim().replace(/^git\+/, '').replace(/\.git$/, '')
  const parsed = new URL(normalized)
  if (parsed.hostname !== 'github.com') {
    throw new Error(`Expected github.com repository URL, got: ${repoUrl}`)
  }
  const slug = parsed.pathname.replace(/^\/+|\/+$/g, '')
  if (!/^[^/]+\/[^/]+$/.test(slug)) {
    throw new Error(`Invalid GitHub repository slug in URL: ${repoUrl}`)
  }
  return slug
}

export function rewriteReadme(markdown, rawBase, blobBase) {
  return String(markdown)
    .replace(/(\bsrc=["'])(?:\.\/)?(?!https?:\/\/|data:|#)([^"']+)/g, (_, prefix, rel) => prefix + rawBase + rel)
    .replace(/(\bhref=["'])\.\//g, (_, prefix) => prefix + blobBase)
    .replace(/(!\[[^\]\n]*\]\()(?:\.\/)?(?!https?:\/\/|data:|#)([^)\s]+)/g, (_, prefix, rel) => prefix + rawBase + rel)
    .replace(/(\]\()\.\//g, (_, prefix) => prefix + blobBase)
}

function pack(cwd, ...args) {
  const npmArgs = ['pack', '--offline', '--ignore-scripts', '--json', ...args]
  const npmCli = resolveNpmCli()
  const output = npmCli
    ? execFileSync(process.execPath, [npmCli, ...npmArgs], { cwd, encoding: 'utf8' })
    : process.platform === 'win32'
      ? execFileSync(
          process.env.ComSpec || 'cmd.exe',
          ['/d', '/s', '/c', ['npm', ...npmArgs].join(' ')],
          { cwd, encoding: 'utf8' },
        )
      : execFileSync('npm', npmArgs, { cwd, encoding: 'utf8' })
  return JSON.parse(output)[0]
}

export function getPackManifest(cwd = root) {
  return pack(cwd, '--dry-run')
}

export async function packRelease({ cwd = root, destination = resolve(root, 'artifacts') } = {}) {
  const resolvedCwd = resolve(cwd)
  const resolvedDestination = resolve(destination)
  const { repository, version } = JSON.parse(await readFile(join(resolvedCwd, 'package.json'), 'utf8'))
  const slug = parseGithubRepoSlug(repository?.url ?? repository)
  const tag = `v${version}`
  const rawBase = `https://raw.githubusercontent.com/${slug}/${tag}/`
  const blobBase = `https://github.com/${slug}/blob/${tag}/`

  const { files } = getPackManifest(resolvedCwd)
  if (!files.some(file => file.path === 'dist/client.js')) {
    throw new Error('Build dist/client.js before packing the release (npm run build).')
  }

  const staging = await mkdtemp(join(tmpdir(), 'dsh-duangduang-chat-pack-'))
  try {
    for (const { path } of files) {
      const target = join(staging, path)
      await mkdir(dirname(target), { recursive: true })
      await copyFile(join(resolvedCwd, path), target)
    }
    for (const filename of ['README.md', 'README.en.md']) {
      const target = join(staging, filename)
      if (!existsSync(target)) continue
      await writeFile(target, rewriteReadme(await readFile(target, 'utf8'), rawBase, blobBase))
    }

    const { filename } = pack(staging, '--pack-destination=.')
    await mkdir(resolvedDestination, { recursive: true })
    const outputPath = join(resolvedDestination, filename)
    await copyFile(join(staging, filename), outputPath)
    return outputPath
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

if (isCliEntry(import.meta.url)) {
  const destination = resolve(root, process.argv[2] ?? 'artifacts')
  console.log(await packRelease({ cwd: root, destination }))
}
