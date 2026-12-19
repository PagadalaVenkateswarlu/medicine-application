import { spawnSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import {
  assertProductionBuildPolicy,
  assertProductionBundlePolicy,
} from './production-build-policy.mjs'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const environment = { ...loadEnv('production', projectRoot, ''), ...process.env }
assertProductionBuildPolicy(environment)

const viteCli = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
const result = spawnSync(process.execPath, [viteCli, 'build', ...process.argv.slice(2)], {
  cwd: projectRoot,
  env: process.env,
  stdio: 'inherit',
})

if (result.error) throw result.error
if (result.status === 0) {
  const argumentsList = process.argv.slice(2)
  const outDirIndex = argumentsList.indexOf('--outDir')
  const outDirOption = argumentsList.find((argument) => argument.startsWith('--outDir='))
  const outDir = outDirIndex >= 0
    ? argumentsList[outDirIndex + 1]
    : outDirOption?.slice('--outDir='.length) || 'dist'
  const outputDirectory = path.resolve(projectRoot, outDir)
  const assets = []

  async function collectJavaScriptAssets(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const assetPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        await collectJavaScriptAssets(assetPath)
      } else if (entry.isFile() && entry.name.endsWith('.js')) {
        assets.push({
          path: path.relative(projectRoot, assetPath),
          content: await readFile(assetPath, 'utf8'),
        })
      }
    }
  }

  await collectJavaScriptAssets(outputDirectory)
  assertProductionBundlePolicy(assets)
}
process.exitCode = result.status ?? 1
