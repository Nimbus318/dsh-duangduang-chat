import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./', import.meta.url))
const distClient = resolve(root, 'dist/client.js')
if (!existsSync(distClient)) {
  throw new Error('Build dist/client.js before packing (npm run build).')
}

const staging = await mkdtemp(join(tmpdir(), 'dsh-floating-chat-pack-'))
try {
  const manifest = JSON.parse(execFileSync('npm', ['pack', '--offline', '--ignore-scripts', '--json', '--dry-run'], {
    cwd: root,
    encoding: 'utf8',
  }))[0]
  for (const { path } of manifest.files) {
    const dest = join(staging, path)
    await mkdir(dirname(dest), { recursive: true })
    await copyFile(join(root, path), dest)
  }
  const packed = JSON.parse(execFileSync('npm', ['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination=.'], {
    cwd: staging,
    encoding: 'utf8',
  }))[0]
  const outDir = resolve(root, process.argv[2] ?? 'artifacts')
  await mkdir(outDir, { recursive: true })
  const outFile = join(outDir, packed.filename)
  await copyFile(join(staging, packed.filename), outFile)
  console.log(outFile)
} finally {
  await rm(staging, { recursive: true, force: true })
}
