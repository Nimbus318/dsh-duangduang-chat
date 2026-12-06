import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const [archivePath, runtimeDir] = process.argv.slice(2)
assert(archivePath && runtimeDir, 'Usage: node scripts/ci/smoke-dsh.mjs <package.tgz> <DSH runtime directory>')
const archive = resolve(archivePath)
const cli = resolve(runtimeDir, 'node_modules/@deepseek-ai/dsh/lib/bin.js')
const isWindows = process.platform === 'win32'
const scratch = await mkdtemp(join(tmpdir(), 'duangduang-dsh-ci-'))
const home = join(scratch, 'home')
const workspace = join(scratch, 'empty-workspace')
const profile = 'release-smoke'
const profileArgs = ['--profile', profile]
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|PNPM_HOME|COREPACK_HOME|LANG|LC_ALL|LOGNAME|SHELL|USER|CI)$/i.test(key),
))

const pathKey = Object.keys(env).find(key => /^path$/i.test(key)) || 'PATH'
env[pathKey] = [dirname(process.execPath), env[pathKey]].filter(Boolean).join(delimiter)
Object.assign(env, {
  HOME: home,
  USERPROFILE: home,
  DSH_HOME: home,
  DSH_TELEMETRY_DISABLED: '1',
  TMPDIR: join(scratch, 'tmp'),
  TEMP: join(scratch, 'tmp'),
  TMP: join(scratch, 'tmp'),
  NO_COLOR: '1',
  NO_PROXY: 'localhost,127.0.0.1',
  npm_config_registry: 'https://registry.npmjs.org',
})
if (isWindows) {
  env.APPDATA = join(home, 'AppData', 'Roaming')
  env.LOCALAPPDATA = join(home, 'AppData', 'Local')
}

const cleanLog = value => value.replace(/\u001b\[[0-9;]*m/g, '')
const redact = value => cleanLog(value).replace(/(\?token=)[^\s]+/g, '$1[redacted]')

function runCli(args) {
  try {
    return execFileSync(process.execPath, [cli, ...args], {
      cwd: workspace,
      env,
      encoding: 'utf8',
      timeout: 120_000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch (error) {
    throw new Error(`DSH ${args[0]} failed: ${redact(`${error.stdout || ''}\n${error.stderr || error.message}`).slice(-6000)}`)
  }
}

let host
async function stopHost() {
  if (!host) return
  const child = host
  host = undefined
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  const exited = once(child, 'exit')
  if (isWindows) {
    const taskkill = join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'taskkill.exe')
    try {
      execFileSync(taskkill, ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore', timeout: 8_000 })
    } catch (error) {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      else if (error.code !== 'ESRCH') throw error
    }
  } else {
    process.kill(-child.pid, 'SIGTERM')
  }
  if (await Promise.race([exited.then(() => true), delay(6_000, false, { ref: false })])) return
  if (isWindows) child.kill()
  else process.kill(-child.pid, 'SIGKILL')
  assert(await Promise.race([exited.then(() => true), delay(4_000, false, { ref: false })]), 'DSH host did not stop')
}

async function startHost() {
  host = spawn(process.execPath, [cli, ...profileArgs, '--no-open', '--port', '0'], {
    cwd: workspace,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !isWindows,
    windowsHide: true,
  })
  let log = ''
  const append = chunk => { log = (log + chunk).slice(-24_000) }
  for (const stream of [host.stdout, host.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', append)
  }
  let launchError
  host.on('error', error => { launchError = error })
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline && !launchError && host.exitCode === null && host.signalCode === null) {
    const entry = cleanLog(log).match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+\/[^\s]*\?token=[^\s]+/)?.[0]
    if (entry) {
      const origin = new URL(entry).origin
      const response = await fetch(entry, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
      const cookie = response.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
      assert(cookie, 'DSH Web did not set a session cookie')
      const landing = response.status === 302 || response.status === 303
        ? await fetch(origin, { headers: { cookie }, signal: AbortSignal.timeout(10_000) })
        : response
      assert.equal(landing.status, 200, 'DSH Web landing returned non-200')
      const html = await landing.text()
      assert.match(html, /<html/i, 'DSH Web returned no HTML')
      return { origin, cookie }
    }
    await delay(120)
  }
  throw new Error(`DSH Web could not start\n${redact(`${launchError?.message || ''}\n${log}`).slice(-6000)}`)
}

try {
  await Promise.all([workspace, env.TMPDIR, home, env.APPDATA, env.LOCALAPPDATA].filter(Boolean).map(dir => mkdir(dir, { recursive: true })))
  const version = runCli(['--version'])
  runCli([...profileArgs, '--from-default-profile', 'web', '--dump-config'])
  runCli(['plugin', ...profileArgs, 'add', archive])

  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  const installed = JSON.parse(await readFile(join(home, `profiles/${profile}/node_modules/${pkg.name}/package.json`), 'utf8'))
  assert.equal(installed.name, pkg.name)
  assert.equal(installed.version, pkg.version)
  assert.equal(Object.keys(installed.peerDependencies || {}).length, 0)

  const effectiveConfig = runCli([...profileArgs, '--dump-config'])
  assert.match(effectiveConfig, /id:\s*duangduang-chat\b/)
  assert.match(effectiveConfig, /name:\s*dsh-duangduang-chat\b/)

  await startHost()
  console.log(`Installed and started ${installed.name}@${installed.version} via official DSH ${version} (${process.platform})`)
} finally {
  try {
    await stopHost()
  } finally {
    await rm(scratch, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 })
  }
}
