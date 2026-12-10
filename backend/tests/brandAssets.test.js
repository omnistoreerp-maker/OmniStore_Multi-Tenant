'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), 'utf8');

describe('OmniStore brand asset integrity', () => {
  test('preserves the user-provided SVG source byte-for-byte', () => {
    const original = fs.readFileSync(path.join(ROOT, 'brand/logo/omnistore-logo-system-source.svg'));
    const compatibility = fs.readFileSync(path.join(ROOT, 'brand/logo/omnistore-logo-connected-o.svg'));
    const digest = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

    expect(original.length).toBeGreaterThan(1000);
    expect(digest(original)).toBe('d6aaf4cc773c6a1a6e929c98f5d5ef52f0ec47091c04ceb089e51f55236524f4');
    expect(read('brand/logo/omnistore-logo-system-source.svg')).toContain('<symbol id="mk"');
    expect(read('brand/logo/omnistore-logo-system-source.svg')).toContain('<symbol id="mk1"');
    expect(compatibility.toString('utf8')).toContain('viewBox="0 0 100 100"');
  });

  test('ships separate vector marks and wordmarks for light and dark surfaces', () => {
    const assets = [
      'brand/logo/omnistore-mark.svg',
      'brand/logo/omnistore-mark-mono-black.svg',
      'brand/logo/omnistore-mark-mono-white.svg',
      'brand/logo/omnistore-wordmark-light.svg',
      'brand/logo/omnistore-wordmark-dark.svg',
      'brand/logo/omnistore-wordmark-mono-black.svg',
      'brand/logo/omnistore-wordmark-mono-white.svg'
    ];

    assets.forEach((asset) => {
      const svg = read(asset);
      expect(svg).toMatch(/^<svg\b/);
      expect(svg).toContain('viewBox=');
      expect(svg).toContain('</svg>');
    });

    expect(read('brand/logo/omnistore-mark.svg')).toContain('#7C5CF0');
    expect(read('brand/logo/omnistore-mark.svg')).toContain('#22D3EE');
    expect(read('brand/logo/omnistore-wordmark-dark.svg')).toContain('#A78BFA');
  });

  test('all PWA manifest icon and shortcut paths resolve to local SVG assets', () => {
    const manifest = JSON.parse(read('manifest.json'));
    const refs = [
      ...(manifest.icons || []).map((icon) => icon.src),
      ...(manifest.shortcuts || []).flatMap((shortcut) => (shortcut.icons || []).map((icon) => icon.src))
    ];

    expect(manifest.theme_color).toBe('#0A0716');
    expect(refs.length).toBeGreaterThanOrEqual(12);
    refs.forEach((relativePath) => {
      expect(fs.existsSync(path.join(ROOT, relativePath))).toBe(true);
      expect(relativePath.endsWith('.svg')).toBe(true);
    });
  });

  test('public, login, and workspace shells reference the official mark', () => {
    expect(read('index.html')).toContain('brand/logo/omnistore-mark.svg');
    expect(read('platform.html')).toContain('icons/omnistore-icon-192.svg');
    expect(read('landing.html')).toContain('icons/omnistore-icon-192.svg');
    expect(read('online-games/index.html')).toContain('../brand/logo/omnistore-mark.svg');

    const workspace = read('employee-workspace.html');
    expect(workspace.match(/brand\/logo\/omnistore-logo-connected-o\.svg/g)).toHaveLength(2);
    expect(read('brand/logo/omnistore-logo-connected-o.svg')).toContain('#7C5CF0');
  });
});

