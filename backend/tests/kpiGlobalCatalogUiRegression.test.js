'use strict';
// M5 Objective 3 — UI regression: localized global-catalog explanation.
//
// Verifies the i18n dictionary in platform/ui/omnistore-workspace.js defines
// every global_catalog translation key referenced by the Manager and
// BranchManager workspaces, in both ar and en locales, and that no value is a
// raw translation key (which would leak literally into the UI).
//
// No browser, no Playwright, no new dependencies: reads the shared JS module
// as text and asserts on dictionary key/value pairs.

const fs = require('fs');
const path = require('path');

const DICT_PATH = path.resolve(__dirname, '../../platform/ui/omnistore-workspace.js');

const REQUIRED_KEYS = [
  'manager_kpi_inventory_global_catalog',
  'branchmanager_kpi_inventory_global_catalog',
  'branchmanager_kpi_serialized_global_catalog'
];

// Each key must appear once per locale (ar + en) = exactly 2 occurrences.
const EXPECTED_OCCURRENCES = 2;

function findKeyValues(source, key) {
  // Word boundary prevents matching the key as a substring of branchmanager_* keys.
  // All DICT values use single quotes; [^']* stops at the closing quote.
  const re = new RegExp('\\b' + key + "\\s*:\\s*'([^']*)'", 'g');
  const values = [];
  let match;
  while ((match = re.exec(source)) !== null) {
    values.push(match[1]);
  }
  return values;
}

describe('Objective 3 — UI localized global-catalog explanation', () => {
  let source;

  beforeAll(() => {
    source = fs.readFileSync(DICT_PATH, 'utf8');
  });

  REQUIRED_KEYS.forEach((key) => {
    test(`DICT defines ${key} in both ar and en (no raw key leakage)`, () => {
      const values = findKeyValues(source, key);
      // Must appear once per locale (ar + en).
      expect(values.length).toBe(EXPECTED_OCCURRENCES);
      // Neither value may be the raw key or contain it.
      values.forEach((value) => {
        expect(value).toBeDefined();
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
        expect(value).not.toBe(key);
        expect(value).not.toContain(key);
      });
    });
  });

  test('Manager inventory global_catalog differs between ar and en', () => {
    const values = findKeyValues(source, 'manager_kpi_inventory_global_catalog');
    expect(values.length).toBe(EXPECTED_OCCURRENCES);
    expect(values[0]).not.toBe(values[1]);
  });

  test('BranchManager inventory global_catalog differs between ar and en', () => {
    const values = findKeyValues(source, 'branchmanager_kpi_inventory_global_catalog');
    expect(values.length).toBe(EXPECTED_OCCURRENCES);
    expect(values[0]).not.toBe(values[1]);
  });

  test('BranchManager serialized global_catalog differs between ar and en', () => {
    const values = findKeyValues(source, 'branchmanager_kpi_serialized_global_catalog');
    expect(values.length).toBe(EXPECTED_OCCURRENCES);
    expect(values[0]).not.toBe(values[1]);
  });
});
