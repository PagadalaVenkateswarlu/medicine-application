import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const files = [
  path.join(root, 'src/lib/localization.jsx'),
  path.join(root, 'src/lib/workspaceTranslations.js'),
  path.join(root, 'src/lib/storefrontUiTranslations.js'),
  path.join(root, 'src/lib/extraUiTranslations.js'),
]
const missing = files.filter((file) => !fs.existsSync(file))
if (missing.length) {
  console.error(`FAIL: Missing localization source files: ${missing.join(', ')}`)
  process.exit(1)
}

const localization = fs.readFileSync(files[0], 'utf8')
if (!localization.includes("export const appLanguages")) {
  console.error('FAIL: App language registry is missing.')
  process.exit(1)
}

console.log('PASS: Localization source registry and translation modules are present.')
