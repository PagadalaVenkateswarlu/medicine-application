import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const files = [
  path.join(root, "src/lib/localization.jsx"),
  path.join(root, "src/lib/workspaceTranslations.js"),
  path.join(root, "src/lib/storefrontUiTranslations.js"),
  path.join(root, "src/lib/extraUiTranslations.js"),
];
const missing = files.filter((file) => !fs.existsSync(file));
if (missing.length) {
  console.error(
    `FAIL: Missing localization source files: ${missing.join(", ")}`,
  );
  process.exit(1);
}

const localization = fs.readFileSync(files[0], "utf8");
if (!localization.includes("export const appLanguages")) {
  console.error("FAIL: App language registry is missing.");
  process.exit(1);
}

// Each catalog module is imported directly so the check reads the same exported
// maps the app ships. Keys that are declared in a catalog must be present in
// every locale table; draft translations (English fallback) are reported as a
// review note but do not fail the gate.
const catalogModules = [
  {
    name: "workspace UI",
    module: "src/lib/workspaceUiTranslations.js",
    locales: "workspaceUiTranslations",
    keys: "workspaceUiMessageKeys",
  },
  {
    name: "common UI",
    module: "src/lib/commonUiTranslations.js",
    locales: "commonUiTranslations",
    keys: "commonUiTranslationMessageKeys",
  },
  {
    name: "customer entry UI",
    module: "src/lib/customerEntryUiTranslations.js",
    locales: "customerEntryUiTranslations",
    keys: "customerEntryUiTranslationMessageKeys",
  },
  {
    name: "storefront UI",
    module: "src/lib/storefrontUiTranslations.js",
    locales: "storefrontUiTranslations",
    keys: null,
  },
  {
    name: "operations UI",
    module: "src/lib/operationsUiTranslations.js",
    locales: "operationsUiTranslations",
    keys: null,
  },
  {
    name: "compliance UI",
    module: "src/lib/complianceUiTranslations.js",
    locales: "complianceUiTranslations",
    keys: null,
  },
];

const workspace = await import(
  path.join(root, "src/lib/workspaceTranslations.js")
);
const supportedLocales = Object.keys(workspace.workspaceMessages || {}).sort();
if (supportedLocales.length < 23) {
  console.error(
    `FAIL: Expected 23+ locales, found ${supportedLocales.length}.`,
  );
  process.exit(1);
}

const violations = [];
const draftCoverage = [];
for (const catalog of catalogModules) {
  let namespace;
  try {
    namespace = await import(path.join(root, catalog.module));
  } catch (error) {
    violations.push(
      `${catalog.name}: could not import ${catalog.module}: ${error.message}`,
    );
    continue;
  }
  const translations = namespace[catalog.locales];
  if (!translations) {
    violations.push(`${catalog.name}: missing export "${catalog.locales}"`);
    continue;
  }
  const missingLocales = supportedLocales.filter(
    (locale) => !(locale in translations),
  );
  if (missingLocales.length) {
    violations.push(
      `${catalog.name}: missing locales ${missingLocales.join(", ")}`,
    );
  }
  const declaredKeys = catalog.keys ? namespace[catalog.keys] : null;
  const keySet = new Set(declaredKeys || Object.keys(translations["en-IN"] || {}));
  const keyList = [...keySet];
  if (!keyList.length) {
    violations.push(`${catalog.name}: no message keys found`);
    continue;
  }
  for (const locale of supportedLocales) {
    const table = translations[locale];
    if (!table) continue;
    const absent = keyList.filter((key) => !(key in table));
    if (absent.length) {
      violations.push(
        `${catalog.name} [${locale}]: ${absent.length} key(s) absent: ${absent.slice(0, 3).join(" | ")}`,
      );
    }
  }
  const englishDraft = supportedLocales
    .filter((locale) => locale !== "en-IN")
    .reduce((count, locale) => {
      const table = translations[locale] || {};
      return (
        count +
        keyList.filter(
          (key) => typeof table[key] !== "string" || !table[key].trim(),
        ).length
      );
    }, 0);
  draftCoverage.push({
    name: catalog.name,
    keys: keyList.length,
    draftFallbackEntries: englishDraft,
  });
}

if (violations.length) {
  console.error(
    `FAIL: Translation coverage problems:\n- ${violations.join("\n- ")}`,
  );
  process.exit(1);
}

const totalDraftFallback = draftCoverage.reduce(
  (sum, item) => sum + item.draftFallbackEntries,
  0,
);
for (const item of draftCoverage) {
  console.log(
    `  ${item.name}: ${item.keys} keys, ${item.draftFallbackEntries} non-English draft fallback entries`,
  );
}
console.log(
  `PASS: Localization source registry and ${catalogModules.length} catalogs cover ${supportedLocales.length} locales (${totalDraftFallback} draft entries still need fluent review).`,
);
