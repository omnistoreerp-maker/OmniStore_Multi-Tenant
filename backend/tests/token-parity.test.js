"use strict";

// Token parity test: verifies platform/omni-unified.css CSS custom properties
// match brand/design-system/tokens.json values.
// Prevents design-token drift between the JSON source of truth and the CSS runtime projection.
// No new dependencies; uses only Node.js built-ins (fs, path).

const fs = require("fs");
const path = require("path");

const TOKENS_PATH = path.join(__dirname, "..", "..", "brand", "design-system", "tokens.json");
const CSS_PATH = path.join(__dirname, "..", "..", "platform", "omni-unified.css");

let tokens;
try {
  tokens = JSON.parse(fs.readFileSync(TOKENS_PATH, "utf8"));
} catch (err) {
  throw new Error("Cannot read tokens.json: " + err.message);
}

let css;
try {
  css = fs.readFileSync(CSS_PATH, "utf8");
} catch (err) {
  throw new Error("Cannot read omni-unified.css: " + err.message);
}

// Normalize whitespace: collapse all whitespace runs to a single space, trim.
function normalize(s) {
  return String(s).replace(/\s+/g, " ").trim();
}

// Map CSS variable name -> JSON token path
// Only direct token-to-variable mappings (no composite values like --omni-font
// which intentionally combines fontFamilyArabic + fontFamily).
const tokenMap = {
  "--omni-primary": ["colors", "primary"],
  "--omni-primary-hover": ["colors", "primaryHover"],
  "--omni-primary-strong": ["colors", "primaryStrong"],
  "--omni-primary-light": ["colors", "primaryLight"],
  "--omni-secondary": ["colors", "secondary"],
  "--omni-secondary-light": ["colors", "secondaryLight"],
  "--omni-surface": ["colors", "surface"],
  "--omni-surface-alt": ["colors", "surfaceAlt"],
  "--omni-bg": ["colors", "bg"],
  "--omni-text-primary": ["colors", "textPrimary"],
  "--omni-text-secondary": ["colors", "textSecondary"],
  "--omni-text-muted": ["colors", "textMuted"],
  "--omni-text-inverse": ["colors", "textInverse"],
  "--omni-success": ["colors", "success"],
  "--omni-success-light": ["colors", "successLight"],
  "--omni-warning": ["colors", "warning"],
  "--omni-warning-light": ["colors", "warningLight"],
  "--omni-danger": ["colors", "danger"],
  "--omni-danger-light": ["colors", "dangerLight"],
  "--omni-info": ["colors", "info"],
  "--omni-info-light": ["colors", "infoLight"],
  "--omni-border": ["colors", "border"],
  "--omni-accent": ["colors", "accent"],
  "--omni-accent-light": ["colors", "accentLight"],
  "--omni-radius-sm": ["borderRadius", "sm"],
  "--omni-radius-md": ["borderRadius", "md"],
  "--omni-radius-lg": ["borderRadius", "lg"],
  "--omni-radius-full": ["borderRadius", "full"],
  "--omni-shadow-sm": ["shadows", "sm"],
  "--omni-shadow-md": ["shadows", "md"],
  "--omni-shadow-lg": ["shadows", "lg"],
  "--omni-shadow-xl": ["shadows", "xl"],
  "--omni-space-xs": ["spacing", "xs"],
  "--omni-space-sm": ["spacing", "sm"],
  "--omni-space-md": ["spacing", "md"],
  "--omni-space-lg": ["spacing", "lg"],
  "--omni-space-xl": ["spacing", "xl"],
  "--omni-space-xxl": ["spacing", "xxl"],
  "--omni-font-mono": ["typography", "fontFamilyMono"],
  // --omni-font is intentionally a composite (fontFamilyArabic + fontFamily),
  // not a direct 1:1 token mapping.
};

function getNested(obj, pathArr) {
  let cur = obj;
  for (const p of pathArr) {
    if (cur == null || typeof cur !== "object" || !(p in cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

// Extract CSS variable value, handling multi-line values.
// Strips the variable name and colon, captures everything until the next
// semicolon or closing brace, normalizes whitespace.
function extractCssVar(cssText, varName) {
  // Match varName: value; or varName: value } (handling multi-line)
  const startIdx = cssText.indexOf(varName + ":");
  if (startIdx === -1) return null;
  const afterName = cssText.slice(startIdx + varName.length + 1);
  // Find the end of the value: semicolon or closing brace
  let endIdx = afterName.length;
  const semiIdx = afterName.indexOf(";");
  const braceIdx = afterName.indexOf("}");
  if (semiIdx !== -1 && semiIdx < endIdx) endIdx = semiIdx;
  if (braceIdx !== -1 && braceIdx < endIdx) endIdx = braceIdx;
  const raw = afterName.slice(0, endIdx);
  return normalize(raw);
}

test("design token parity: every CSS variable matches tokens.json", () => {
  const failures = [];

  for (const [cssVar, jsonPath] of Object.entries(tokenMap)) {
    const expected = getNested(tokens, jsonPath);
    const actual = extractCssVar(css, cssVar);

    if (expected === undefined) {
      failures.push(
        cssVar + ": JSON token path " + jsonPath.join(".") + " not found"
      );
      continue;
    }
    if (actual === null) {
      failures.push(cssVar + ": CSS variable not found in omni-unified.css");
      continue;
    }
    if (normalize(expected) !== actual) {
      failures.push(
        cssVar +
          ': JSON="' +
          normalize(expected) +
          '" CSS="' +
          actual +
          '"'
      );
    }
  }

  expect(failures).toEqual([]);
});
