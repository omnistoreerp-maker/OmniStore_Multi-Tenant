"use strict";

// Token parity test: verifies platform/omni-unified.css CSS custom properties
// match brand/design-system/tokens.json values.
// Prevents design-token drift between the JSON source of truth and the CSS runtime projection.
// No new dependencies; uses only Node.js built-ins (fs, path).
//
// Classification of CSS custom properties:
//   - direct: 1:1 mapping to a JSON token value (compared for equality)
//   - composite: value assembled from multiple JSON tokens (components verified)
//   - implementation: layout/behavior value with no JSON counterpart (existence only)
//
// Fail conditions:
//   - CSS variable appears that is not classified (new unclassified variable)
//   - JSON token changed but CSS variable not updated
//   - CSS variable changed but JSON token not updated
//   - Required token or CSS variable missing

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
// Strip double quotes from CSS string values for comparison with JSON.
function normalize(s) {
  return String(s).replace(/\s+/g, " ").trim().replace(/"/g, "");
}

// Extract CSS variable value from the base [data-omni-ui] block.
// Handles multi-line values by capturing until semicolon or closing brace.
function extractCssVar(cssText, varName) {
  const startIdx = cssText.indexOf(varName + ":");
  if (startIdx === -1) return null;
  const afterName = cssText.slice(startIdx + varName.length + 1);
  let endIdx = afterName.length;
  const semiIdx = afterName.indexOf(";");
  const braceIdx = afterName.indexOf("}");
  if (semiIdx !== -1 && semiIdx < endIdx) endIdx = semiIdx;
  if (braceIdx !== -1 && braceIdx < endIdx) endIdx = braceIdx;
  const raw = afterName.slice(0, endIdx);
  return normalize(raw);
}

function getNested(obj, pathArr) {
  let cur = obj;
  for (const p of pathArr) {
    if (cur == null || typeof cur !== "object" || !(p in cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

// Classification of all 66 --omni-* CSS custom properties.
//
// direct: { cssVar, jsonPath } — value compared for equality against JSON token
// composite: { cssVar, components: [{jsonPath, expectedFragment}...] } — each JSON fragment must appear in CSS value
// implementation: { cssVar } — existence only, no JSON comparison
const classifications = {
  direct: {
    // Brand
    "--omni-brand-name": ["brand", "name"],
    "--omni-brand-product": ["brand", "product"],
    // Colors
    "--omni-primary": ["colors", "primary"],
    "--omni-primary-hover": ["colors", "primaryHover"],
    "--omni-primary-strong": ["colors", "primaryStrong"],
    "--omni-primary-light": ["colors", "primaryLight"],
    "--omni-secondary": ["colors", "secondary"],
    "--omni-secondary-light": ["colors", "secondaryLight"],
    "--omni-accent": ["colors", "accent"],
    "--omni-accent-light": ["colors", "accentLight"],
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
    // Typography
    "--omni-font-mono": ["typography", "fontFamilyMono"],
    "--omni-weight-regular": ["typography", "fontWeightRegular"],
    "--omni-weight-medium": ["typography", "fontWeightMedium"],
    "--omni-weight-semibold": ["typography", "fontWeightSemibold"],
    "--omni-weight-bold": ["typography", "fontWeightBold"],
    "--omni-weight-extrabold": ["typography", "fontWeightExtrabold"],
    "--omni-line-height-tight": ["typography", "lineHeightTight"],
    "--omni-line-height-normal": ["typography", "lineHeightNormal"],
    "--omni-line-height-relaxed": ["typography", "lineHeightRelaxed"],
    // Spacing
    "--omni-space-xs": ["spacing", "xs"],
    "--omni-space-sm": ["spacing", "sm"],
    "--omni-space-md": ["spacing", "md"],
    "--omni-space-lg": ["spacing", "lg"],
    "--omni-space-xl": ["spacing", "xl"],
    "--omni-space-xxl": ["spacing", "xxl"],
    // Border radius
    "--omni-radius-sm": ["borderRadius", "sm"],
    "--omni-radius-md": ["borderRadius", "md"],
    "--omni-radius-lg": ["borderRadius", "lg"],
    "--omni-radius-xl": ["borderRadius", "xl"],
    "--omni-radius-full": ["borderRadius", "full"],
    // Shadows
    "--omni-shadow-sm": ["shadows", "sm"],
    "--omni-shadow-md": ["shadows", "md"],
    "--omni-shadow-lg": ["shadows", "lg"],
    "--omni-shadow-xl": ["shadows", "xl"],
    // Breakpoints
    "--omni-break-sm": ["breakpoints", "sm"],
    "--omni-break-md": ["breakpoints", "md"],
    "--omni-break-lg": ["breakpoints", "lg"],
    "--omni-break-xl": ["breakpoints", "xl"],
    // Z-index
    "--omni-z-dropdown": ["zIndex", "dropdown"],
    "--omni-z-modal": ["zIndex", "modal"],
    "--omni-z-tooltip": ["zIndex", "tooltip"],
    // Logo
    "--omni-logo-primary": ["logo", "primary"],
    "--omni-logo-viewbox": ["logo", "viewBox"],
    "--omni-logo-safe-area": ["logo", "safeArea"],
    "--omni-logo-min-width": ["logo", "minWidth"],
  },

  composite: {
    // --omni-font: assembled from fontFamilyArabic + fontFamily (system fallback)
    "--omni-font": [
      { jsonPath: ["typography", "fontFamilyArabic"] },
      { jsonPath: ["typography", "fontFamily"] },
    ],
  },

  implementation: [
    "--omni-header-height",
    "--omni-nav-width",
    "--omni-nav-width-collapsed",
    "--omni-transition",
  ],
};

// Collect every --omni-* variable declared in the CSS base block.
function collectCssVariables(cssText) {
  const vars = new Set();
  const regex = /--omni-[a-zA-Z0-9-]+:/g;
  let match;
  while ((match = regex.exec(cssText)) !== null) {
    vars.add(match[0].slice(0, -1)); // strip trailing colon
  }
  return vars;
}

test("design token parity: all 66 CSS variables classified and matched", () => {
  const failures = [];
  const cssVars = collectCssVariables(css);

  // Build the set of all classified variable names.
  const classified = new Set();
  for (const cssVar of Object.keys(classifications.direct)) classified.add(cssVar);
  for (const cssVar of Object.keys(classifications.composite)) classified.add(cssVar);
  for (const cssVar of classifications.implementation) classified.add(cssVar);

  // Fail condition 1: CSS variable not classified (new unclassified variable)
  for (const cssVar of cssVars) {
    if (!classified.has(cssVar)) {
      failures.push(cssVar + ": CSS variable declared but not classified in token parity test");
    }
  }

  // Fail condition 2: classified variable not declared in CSS
  for (const cssVar of classified) {
    if (!cssVars.has(cssVar)) {
      failures.push(cssVar + ": classified variable not declared in omni-unified.css");
    }
  }

  // Fail condition 3: direct token mismatch
  for (const [cssVar, jsonPath] of Object.entries(classifications.direct)) {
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

  // Fail condition 4: composite token components missing from CSS
  for (const [cssVar, components] of Object.entries(classifications.composite)) {
    const actual = extractCssVar(css, cssVar);
    if (actual === null) {
      failures.push(cssVar + ": CSS variable not found in omni-unified.css");
      continue;
    }
    for (const comp of components) {
      const expected = getNested(tokens, comp.jsonPath);
      if (expected === undefined) {
        failures.push(
          cssVar + ": JSON component " + comp.jsonPath.join(".") + " not found"
        );
        continue;
      }
      if (!actual.includes(String(expected))) {
        failures.push(
          cssVar +
            ': CSS value does not contain JSON component "' +
            String(expected) +
            '" from ' +
            comp.jsonPath.join(".")
        );
      }
    }
  }

  // Fail condition 5: implementation variable existence
  for (const cssVar of classifications.implementation) {
    const actual = extractCssVar(css, cssVar);
    if (actual === null) {
      failures.push(cssVar + ": implementation variable not found in omni-unified.css");
    }
  }

  expect(failures).toEqual([]);
});
