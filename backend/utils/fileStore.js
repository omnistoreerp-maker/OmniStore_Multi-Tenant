const fs = require('fs');
const path = require('path');
const logger = require('./logger');

// Tests point DIGITRONICS_DATA_DIR at an isolated temp directory; when the
// variable is unset the default location (and runtime behavior) is unchanged.
const DATA_DIR = process.env.DIGITRONICS_DATA_DIR
  ? path.resolve(process.env.DIGITRONICS_DATA_DIR)
  : path.join(__dirname, '..', 'data');

function _empty(name) {
  return name === 'sales' ? { invoices: [] } : {};
}

let _dirEnsured = false;

// Read cache: parsed content keyed by store name, validated by mtime.
// Avoids re-reading and re-parsing unchanged files on every request.
// The cache only reflects states that were durably written: it is
// refreshed after every successful write and invalidated on failure.
const _cache = new Map();

// Normalize a store document to { items: [...] } shape. Legacy callers that
// write whole documents (e.g. voucher repository) keep their own shape;
// this normalizer is only used by the tenant-scoped CRUD methods below.
function _normalizeStore(data) {
  if (!data || typeof data !== 'object') return { items: [] };
  if (Array.isArray(data)) return { items: data };
  if (!Array.isArray(data.items)) data.items = [];
  return data;
}

const fileStore = {
  _ensureDir() {
    if (_dirEnsured) return;
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    _dirEnsured = true;
  },

  _path(name) {
    return path.join(DATA_DIR, name + '.json');
  },

  read(name) {
    const filePath = this._path(name);
    try {
      if (!fs.existsSync(filePath)) {
        // No store yet: serve the empty shape WITHOUT creating a file.
        // Reads stay read-only; the file appears on the first real write.
        const empty = _empty(name);
        _cache.set(name, { data: empty, mtimeMs: 0 });
        return empty;
      }
      const stat = fs.statSync(filePath);
      const cached = _cache.get(name);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.data;

      const raw = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(raw);
      _cache.set(name, { data, mtimeMs: stat.mtimeMs, size: stat.size });
      return data;
    } catch (err) {
      logger.error(`fileStore.read('${name}') failed:`, err.message);
      // JSON.parse throws SyntaxError on corruption; detect it by type,
      // not by error-message text (which varies across Node versions).
      if (err instanceof SyntaxError) {
        logger.warn(`Corrupted ${name}.json – resetting`);
        const empty = _empty(name);
        fileStore.write(name, empty);
        return empty;
      }
      _cache.delete(name);
      return _empty(name);
    }
  },

  // Fresh durable-state read that BYPASSES the in-memory read cache.
  // Returns the current on-disk document even when the cached copy may have
  // been mutated in memory by a caller (the repository whole-document diff
  // needs the state as it was at the START of a write). Read-only: never
  // mutates the cache and never creates the file.
  readRaw(name) {
    const filePath = this._path(name);
    try {
      if (!fs.existsSync(filePath)) return _empty(name);
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (err) {
      return _empty(name);
    }
  },

  // Persist a normalized store document to disk. Internal helper used by
  // the tenant-scoped write/update/delete methods. Does NOT touch the
  // read cache directly — callers that need cache consistency should use
  // the public write() method.
  _persistStore(name, store) {
    const filePath = this._path(name);
    // Ensure the parent directory exists (e.g. car_rental/, tourism/).
    const dir = path.dirname(filePath);
    const tmpPath = filePath + '.tmp';
    try {
      this._ensureDir();
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
      // Atomic replacement: rename overwrites on POSIX and Windows (Node 14+)
      fs.renameSync(tmpPath, filePath);
      const stat = fs.statSync(filePath);
      _cache.set(name, { data: store, mtimeMs: stat.mtimeMs, size: stat.size });
      return true;
    } catch (err) {
      logger.error(`fileStore._persistStore('${name}') failed:`, err.message);
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
      _cache.delete(name);
      return false;
    }
  },

  // Legacy 2-arg mode: write entire `data` as file content (unchanged).
  // Tenant-scoped 3-arg mode: write(name, tenantId, data) — read the store,
  // add/update `data` (keyed by data.id) within the tenant scope, persist.
  write(name, arg2, arg3) {
    // Tenant-scoped mode: write(storeName, tenantId, item)
    if (arg3 !== undefined) {
      const tenantId = arg2;
      const data = arg3;
      const store = _normalizeStore(this.read(name));
      const items = store.items;
      const itemId = data && data.id ? String(data.id) : null;
      const record = { ...data, tenantId };
      let result;
      if (!itemId) {
        // Generate a stable server-side id when the caller supplies none.
        record.id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
      if (itemId) {
        const idx = items.findIndex(i => String(i.id) === itemId && i.tenantId === tenantId);
        if (idx >= 0) {
          items[idx] = { ...items[idx], ...record };
          result = items[idx];
        } else {
          items.push(record);
          result = record;
        }
      } else {
        items.push(record);
        result = record;
      }
      const persisted = this._persistStore(name, store);
      if (!persisted) {
        _cache.delete(name);
        return false;
      }
      return result;
    }
    // Legacy mode: write(name, data)
    const data = arg2;
    const filePath = this._path(name);
    const tmpPath = filePath + '.tmp';
    try {
      this._ensureDir();
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, filePath);
      const stat = fs.statSync(filePath);
      _cache.set(name, { data, mtimeMs: stat.mtimeMs, size: stat.size });
      return true;
    } catch (err) {
      logger.error(`fileStore.write('${name}') failed:`, err.message);
      _cache.delete(name);
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
      return false;
    }
  },

  // List all items in a store filtered by tenantId. Returns an array.
  list(name, tenantId) {
    const store = _normalizeStore(this.read(name));
    return (store.items || []).filter(item => item.tenantId === tenantId);
  },

  // Get a single item by id within a tenant scope. Returns the item or null.
  get(name, tenantId, id) {
    const store = _normalizeStore(this.read(name));
    const itemId = String(id);
    const found = (store.items || []).find(i => String(i.id) === itemId && i.tenantId === tenantId);
    return found || null;
  },

  // Update an item by id within a tenant scope. Returns the updated item,
  // or { error: 'Not found' } when no matching item exists.
  // tenantId and id are stripped from `changes` so a PATCH cannot reassign
  // record ownership to another tenant or change record identity.
  update(name, tenantId, id, changes) {
    const store = _normalizeStore(this.read(name));
    const itemId = String(id);
    const idx = (store.items || []).findIndex(i => String(i.id) === itemId && i.tenantId === tenantId);
    if (idx < 0) return { error: 'Not found' };
    const safeChanges = { ...changes };
    delete safeChanges.tenantId;
    delete safeChanges.id;
    const updated = { ...store.items[idx], ...safeChanges };
    store.items[idx] = updated;
    const persisted = this._persistStore(name, store);
    if (!persisted) {
      _cache.delete(name);
      return { error: 'Persistence failed' };
    }
    return updated;
  },

  // Delete an item by id within a tenant scope. No-op when not found.
  delete(name, tenantId, id) {
    const store = _normalizeStore(this.read(name));
    const itemId = String(id);
    const idx = (store.items || []).findIndex(i => String(i.id) === itemId && i.tenantId === tenantId);
    if (idx < 0) return undefined;
    store.items.splice(idx, 1);
    const persisted = this._persistStore(name, store);
    if (!persisted) {
      _cache.delete(name);
      return false;
    }
    return undefined;
  },

  // Writes are synchronous and write-through, so there is never anything
  // pending; flushAll exists so shutdown code has a stable hook.
  flushAll() {
    return true;
  }
};

module.exports = fileStore;
