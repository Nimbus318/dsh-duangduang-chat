import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build, transform } from 'esbuild'

const here = new URL('./', import.meta.url)

async function main() {
  const { name } = JSON.parse(await readFile(new URL('package.json', here), 'utf8'))
  const rawCss = await readFile(new URL('client/styles.css', here), 'utf8')
  const { code: css } = await transform(rawCss, { loader: 'css', minify: true, target: 'chrome120' })

  await build({
    entryPoints: [fileURLToPath(new URL('client/index.jsx', here))],
    outfile: fileURLToPath(new URL('dist/client.js', here)),
    bundle: true,
    format: 'cjs',
    platform: 'browser',
    target: ['es2022', 'chrome120'],
    minify: true,
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    external: ['react', 'react/jsx-runtime', 'react-dom', '@deepseek-ai/cordis'],
    define: {
      __DSH_DUANGDUANG_CHAT_CSS__: JSON.stringify(css),
    },
    legalComments: 'none',
    banner: {
      js: `window.__ModuleLoader__.load({id:${JSON.stringify(name)},factory(require){const module={exports:{}};const exports=module.exports;`,
    },
    footer: {
      js: 'return module.exports}});',
    },
  })
}

await main()
