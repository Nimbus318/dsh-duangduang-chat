import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { getPackManifest, parseGithubRepoSlug, rewriteReadme } from '../pack-release.mjs'
import {
  buildReleaseCreateArgs,
  releaseTitleFor,
  requireReleaseNotesFile,
  validateBilingualReleaseNotes,
} from '../scripts/ci/release-notes.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function flattenLeafKeys(value, prefix = '') {
  const keys = []
  for (const [key, entry] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      keys.push(...flattenLeafKeys(entry, path))
    } else {
      keys.push(path)
    }
  }
  return keys.sort()
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(ROOT, relativePath), 'utf8'))
}

function isCoveredByPackageFiles(target, files) {
  const rel = target.replace(/^\.\//, '')
  if (rel === 'package.json') return true
  return files.some(entry => {
    const clean = entry.replace(/^\.\//, '').replace(/\/+$/, '')
    return rel === clean || rel.startsWith(`${clean}/`)
  })
}

const WALK_SKIP_DIRS = new Set(['.git', 'node_modules', 'artifacts'])

function walkFilesPosix(dir, baseDir = dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && WALK_SKIP_DIRS.has(entry.name)) continue
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFilesPosix(abs, baseDir))
    } else if (entry.isFile()) {
      out.push(relative(baseDir, abs).replace(/\\/g, '/'))
    }
  }
  return out
}

const LEAK_PATTERNS = [
  { label: 'macOS user home path', re: /\/Users\/[^\s)'"`]+/ },
  { label: 'Linux user home path', re: /\/home\/[^\s)'"`]+/ },
  { label: 'temp directory path', re: /(?:\/private\/tmp\/|\/tmp\/)[^\s)'"`]+/ },
  { label: 'Windows user home path', re: /[A-Za-z]:\\Users\\[^\s)'"`]+/ },
  { label: 'internal finding ID', re: /\b[Ff]0\d+\b/ },
  { label: 'collaboration status marker', re: /\b[Ff]\d+=(?:open|closed|needs-verify|fixed)\b/ },
  { label: 'collaboration block sentinel', re: /<!--\s*END:(?:codex|claude|antigravity|grok)-/ },
]

function findHygieneLeak(text) {
  for (const { label, re } of LEAK_PATTERNS) {
    if (re.test(String(text || ''))) return label
  }
  return ''
}

function collectJsonStrings(value, prefix = '') {
  if (typeof value === 'string') return [{ field: prefix || '(root)', text: value }]
  if (Array.isArray(value)) {
    return value.flatMap((entry, idx) => collectJsonStrings(entry, `${prefix}[${idx}]`))
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => collectJsonStrings(v, prefix ? `${prefix}.${k}` : k))
  }
  return []
}

test('locale metadata maintains exact leaf-key parity and valid detail/icon references', () => {
  const zh = readJson('locale/zh.json')
  const en = readJson('locale/en.json')
  assert.deepEqual(flattenLeafKeys(zh), flattenLeafKeys(en), 'locale/zh.json and locale/en.json keys diverged')

  assert.ok(existsSync(join(ROOT, zh.meta.detail)), `Missing Chinese detail doc: ${zh.meta.detail}`)
  assert.ok(existsSync(join(ROOT, en.meta.detail)), `Missing English detail doc: ${en.meta.detail}`)

  const iconSvg = readFileSync(join(ROOT, 'icon.svg'), 'utf8')
  assert.match(iconSvg, /<svg[^>]+viewBox=/)
})

test('package.json, src/index.mjs, and cordis.patch.yml match dsh-duangduang-chat identity with zero peer/runtime deps', () => {
  const pkg = readJson('package.json')
  assert.equal(pkg.name, 'dsh-duangduang-chat')
  assert.equal(pkg.publishConfig?.access, 'public')
  assert.ok(pkg.author)
  assert.ok(pkg.repository?.url)
  assert.ok(pkg.homepage)
  assert.ok(pkg.bugs?.url)
  assert.equal(pkg.scripts?.prepack, 'node build.mjs')
  assert.ok(pkg.engines?.dsh)
  assert.ok(pkg.engines?.node)

  assert.equal(Object.keys(pkg.dependencies || {}).length, 0, 'Plugin must have zero runtime dependencies')
  assert.equal(Object.keys(pkg.optionalDependencies || {}).length, 0, 'Plugin must have zero optionalDependencies')
  assert.equal(pkg.peerDependencies, undefined, 'Plugin must omit peerDependencies to avoid dshmarket belowMin warnings')
  assert.deepEqual(Object.keys(pkg.devDependencies || {}).sort(), ['esbuild'], 'Only esbuild is allowed in devDependencies')

  const srcIndex = readFileSync(join(ROOT, 'src/index.mjs'), 'utf8')
  assert.match(srcIndex, /export const name = 'duangduang-chat'/)

  const cordisPatch = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8')
  assert.match(cordisPatch, /id:\s*duangduang-chat\b/)
  assert.match(cordisPatch, /name:\s*dsh-duangduang-chat\b/)

  for (const entry of pkg.files) {
    assert.ok(existsSync(join(ROOT, entry)), `Missing package files entry: ${entry}`)
  }
  assert.ok(existsSync(join(ROOT, 'dist', 'client.js')), 'Missing built dist/client.js; run `npm run build`.')

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    assert.equal(typeof target, 'string', `Expected string export target for ${subpath}`)
    if (target.includes('*')) continue
    assert.ok(
      isCoveredByPackageFiles(target, pkg.files),
      `Export ${subpath} -> ${target} is not covered by package.json files`,
    )
  }
})

test('packed npm manifest covers all exports, storefront assets, and excludes docs/media and dev files', () => {
  const pkg = readJson('package.json')
  const manifest = getPackManifest(ROOT)
  const packedPaths = manifest.files.map(entry => entry.path.replace(/\\/g, '/'))
  const packedSet = new Set(packedPaths)

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const cleanTarget = target.replace(/^\.\//, '')
    if (!cleanTarget.includes('*')) {
      assert.ok(packedSet.has(cleanTarget), `Export ${subpath} -> ${cleanTarget} missing from npm pack manifest`)
      continue
    }
    const prefixBeforeWildcard = cleanTarget.slice(0, cleanTarget.indexOf('*'))
    const lastSlash = prefixBeforeWildcard.lastIndexOf('/')
    const baseDirName = lastSlash >= 0 ? prefixBeforeWildcard.slice(0, lastSlash) : ''
    const searchRoot = baseDirName ? join(ROOT, baseDirName) : ROOT
    const regexStr = `^${cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*')}$`
    const matcher = new RegExp(regexStr)
    const repoMatches = walkFilesPosix(searchRoot, ROOT).filter(p => matcher.test(p))
    assert.ok(repoMatches.length > 0, `Wildcard export ${subpath} -> ${cleanTarget} matched 0 files in repo`)
    for (const candidate of repoMatches) {
      assert.ok(
        packedSet.has(candidate),
        `Wildcard export ${subpath} -> ${cleanTarget} expects ${candidate}, missing from npm pack manifest`,
      )
    }
  }

  for (const required of [
    pkg.main?.replace(/^\.\//, ''),
    pkg.icon?.replace(/^\.\//, ''),
    pkg.dsh?.bundle?.patch?.replace(/^\.\//, ''),
    'dist/client.js',
    'README.md',
    'README.en.md',
    'LICENSE',
  ].filter(Boolean)) {
    assert.ok(packedSet.has(required), `Required package entry ${required} missing from npm pack manifest`)
  }

  const forbiddenPrefixes = ['docs/media/', 'test/', 'client/', 'scripts/', '.github/', 'artifacts/']
  for (const filePath of packedPaths) {
    assert.equal(
      forbiddenPrefixes.some(prefix => filePath.startsWith(prefix)),
      false,
      `Disallowed file in npm pack manifest: ${filePath}`,
    )
  }
})

test('pack-release rewrites README media and doc links dynamically from package repository.url', () => {
  const pkg = readJson('package.json')
  const slug = parseGithubRepoSlug(pkg.repository.url)
  const tag = `v${pkg.version}`
  const rawBase = `https://raw.githubusercontent.com/${slug}/${tag}/`
  const blobBase = `https://github.com/${slug}/blob/${tag}/`

  const sample = [
    '[English](./README.en.md)',
    '![drag](docs/media/drag-snap.gif)',
    '![dark](./docs/media/dark-mode.png)',
    '<img src="docs/media/center-resize.gif" alt="resize">',
  ].join('\n')

  const rewritten = rewriteReadme(sample, rawBase, blobBase)
  assert.match(rewritten, new RegExp(`https://github\\.com/${slug}/blob/${tag}/README\\.en\\.md`))
  assert.match(rewritten, new RegExp(`https://raw\\.githubusercontent\\.com/${slug}/${tag}/docs/media/drag-snap\\.gif`))
  assert.match(rewritten, new RegExp(`https://raw\\.githubusercontent\\.com/${slug}/${tag}/docs/media/dark-mode\\.png`))
  assert.match(rewritten, new RegExp(`https://raw\\.githubusercontent\\.com/${slug}/${tag}/docs/media/center-resize\\.gif`))

  for (const readmePath of ['README.md', 'README.en.md']) {
    const content = readFileSync(join(ROOT, readmePath), 'utf8')
    const mediaRefs = [...content.matchAll(/!\[[^\]]*\]\(((?:\.\/)?docs\/media\/[^)\s]+)\)/g)]
    assert.ok(mediaRefs.length >= 5, `${readmePath} must reference docs/media visual assets`)
    for (const [, relPath] of mediaRefs) {
      assert.ok(existsSync(join(ROOT, relPath.replace(/^\.\//, ''))), `${readmePath} references missing media file: ${relPath}`)
    }

    const tarballMatches = [...content.matchAll(/dsh-duangduang-chat-(\d+\.\d+\.\d+)\.tgz/g)]
    assert.ok(tarballMatches.length >= 1, `${readmePath} must reference dsh-duangduang-chat-${pkg.version}.tgz`)
    for (const match of tarballMatches) {
      assert.equal(match[1], pkg.version, `${readmePath} tarball version ${match[1]} drifted from package.json ${pkg.version}`)
    }
    assert.match(content, /dsh-niuma-broker/, `${readmePath} should link to companion dsh-niuma-broker`)
  }
})

test('current package version has curated bilingual release notes and validates missing/incomplete cases', async t => {
  const pkg = readJson('package.json')
  const slug = parseGithubRepoSlug(pkg.repository.url)
  const { notesPath, content } = await requireReleaseNotesFile(pkg.version, ROOT)
  assert.ok(existsSync(notesPath))
  validateBilingualReleaseNotes(content, pkg.version)

  const sandbox = await mkdtemp(join(tmpdir(), 'duangduang-release-notes-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))
  await mkdir(join(sandbox, '.github', 'release-notes'), { recursive: true })
  await writeFile(join(sandbox, '.github', 'release-notes', 'v0.0.1.md'), '   \n', 'utf8')
  await writeFile(join(sandbox, '.github', 'release-notes', 'v0.0.2.md'), '## 中文\n- 仅中文\n', 'utf8')

  await assert.rejects(requireReleaseNotesFile('9.9.9', sandbox), /Add \.github\/release-notes\/v9\.9\.9\.md before publishing\./)
  await assert.rejects(requireReleaseNotesFile('0.0.1', sandbox), /Release notes for v0\.0\.1 are empty\./)
  await assert.rejects(requireReleaseNotesFile('0.0.2', sandbox), /must include a non-empty "## English" section\./)

  const args = buildReleaseCreateArgs({
    tag: `v${pkg.version}`,
    version: pkg.version,
    repository: slug,
    commit: '634964104fdc45f32e62b25bbc4ab79a81268bce',
    notesPath,
  })
  assert.deepEqual(args, [
    'release', 'create', `v${pkg.version}`, '--repo', slug, '--verify-tag',
    '--target', '634964104fdc45f32e62b25bbc4ab79a81268bce',
    '--title', releaseTitleFor(pkg.version), '--notes-file', notesPath, '--draft',
  ])
})

test('checked-in docs, release notes, and metadata contain no local paths or internal tracking markers', () => {
  const pkg = readJson('package.json')
  assert.ok(!pkg.files.some(entry => entry === '.github' || entry.startsWith('.github/')))

  const notesDir = join(ROOT, '.github', 'release-notes')
  for (const file of readdirSync(notesDir).filter(name => /^v.+\.md$/.test(name)).sort()) {
    const content = readFileSync(join(notesDir, file), 'utf8')
    assert.equal(findHygieneLeak(content), '', `Release notes ${file} leaked sensitive/internal text`)
  }

  for (const docPath of ['README.md', 'README.en.md', 'docs/DETAIL.zh.md', 'docs/DETAIL.md']) {
    const text = readFileSync(join(ROOT, docPath), 'utf8')
    assert.equal(findHygieneLeak(text), '', `${docPath} leaked sensitive/internal text`)
  }

  for (const [label, parsedValue] of [
    ['package.json#description', pkg.description],
    ['package.json#keywords', pkg.keywords],
    ['locale/en.json', readJson('locale/en.json')],
    ['locale/zh.json', readJson('locale/zh.json')],
  ]) {
    for (const { field, text } of collectJsonStrings(parsedValue, label)) {
      assert.equal(findHygieneLeak(text), '', `${field} leaked sensitive/internal text`)
    }
  }
})

test('CI, release, and PR-title workflows follow SHA-pinning and 3-OS DSH smoke contracts', () => {
  const ciWorkflow = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  const releaseWorkflow = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8')
  const prTitleWorkflow = readFileSync(join(ROOT, '.github', 'workflows', 'pr-title.yml'), 'utf8')
  const smokeScript = readFileSync(join(ROOT, 'scripts', 'ci', 'smoke-dsh.mjs'), 'utf8')

  assert.match(ciWorkflow, /push:\s*\n\s*branches:\s*\[main,\s*'release\/\*\*'\]/)
  assert.match(ciWorkflow, /\bpull_request:\s*\n/)
  assert.match(ciWorkflow, /\bworkflow_call:\s*\n/)
  assert.match(ciWorkflow, /name:\s*DSH smoke \(\$\{\{\s*matrix\.os\s*\}\}\)/)
  assert.match(ciWorkflow, /needs:\s*verify\b/)
  assert.match(releaseWorkflow, /uses:\s*\.\/\.github\/workflows\/ci\.yml\b/)
  assert.match(prTitleWorkflow, /amannn\/action-semantic-pull-request@[0-9a-f]{40}\b/)
  assert.match(smokeScript, /'--dump-config'/)
  assert.doesNotMatch(smokeScript, /cordis\.patch\.yml/)
})
