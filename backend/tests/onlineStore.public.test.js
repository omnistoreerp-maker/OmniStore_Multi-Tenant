'use strict';

const request = require('supertest');
const fs = require('fs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');

let app;
let dataDir;

beforeAll(() => {
  dataDir = makeTempDataDir('public-storefront');
  seed(dataDir, 'companies', {
    companies: [
      { id: 'tenant-a', code: 'A', name: 'Tenant A', active: true },
      { id: 'tenant-b', code: 'B', name: 'Tenant B', active: true }
    ]
  });
  seed(dataDir, 'onlineStore', {
    storeConfigs: [
      {
        id: 'store-a',
        tenantId: 'tenant-a',
        storeName: 'North Shop',
        storeSlug: 'north-shop',
        whatsappNumber: '+201000000001',
        isActive: true,
        deliveryFee: 25,
        minOrderAmount: 100,
        bannerUrl: '/uploads/north-shop.jpg',
        ownerEmail: 'private@example.test'
      },
      {
        id: 'store-b',
        tenantId: 'tenant-b',
        storeName: 'Hidden Shop',
        storeSlug: 'hidden-shop',
        whatsappNumber: '+201000000002',
        isActive: false,
        deliveryFee: 0,
        minOrderAmount: 0
      }
    ],
    onlineOrders: [
      { id: 'private-order', tenantId: 'tenant-a', customerName: 'Private Customer', totalAmount: 900 }
    ]
  });
  seed(dataDir, 'marketConfig', {
    configs: [
      {
        tenantId: 'tenant-a',
        enabled: true,
        currency: 'EGP',
        productVisibility: { includeAll: false, included: ['PUBLIC-1'] }
      },
      {
        tenantId: 'tenant-b',
        enabled: true,
        currency: 'EGP',
        productVisibility: { includeAll: true }
      }
    ]
  });
  seed(dataDir, 'products', {
    products: [
      { id: 'PUBLIC-1', name: 'Published Product', sku: 'PUB-1', sellPrice: 125, stockQty: 4, description: 'Customer-visible product', imageUrl: '/uploads/public.jpg' },
      { id: 'PRIVATE-1', name: 'Private Tenant Product', sku: 'PRV-1', sellPrice: 999, stockQty: 8, description: 'Must never appear in Tenant A storefront' }
    ]
  });

  app = startServer(dataDir, { AUTH_REQUIRED: 'true' }).app;
});

registerCleanup(() => [], () => {
  if (dataDir && fs.existsSync(dataDir)) {
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
  }
});

describe('anonymous public storefront reads with strict global authentication enabled', () => {
  test('the directory exposes only active store summaries and no tenant/contact internals', async () => {
    const res = await request(app).get('/api/v1/tenant/online-store/store/public/configs');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.storeConfigs).toHaveLength(1);
    expect(res.body.data.storeConfigs[0]).toMatchObject({
      storeName: 'North Shop',
      storeSlug: 'north-shop',
      deliveryFee: 25,
      minOrderAmount: 100
    });
    expect(res.body.data.storeConfigs[0]).not.toHaveProperty('tenantId');
    expect(res.body.data.storeConfigs[0]).not.toHaveProperty('whatsappNumber');
    expect(res.body.data.storeConfigs[0]).not.toHaveProperty('ownerEmail');
  });

  test('a slug lookup exposes the public store contact but never its tenant id or private fields', async () => {
    const res = await request(app).get('/api/v1/tenant/online-store/store/public/north-shop');
    expect(res.status).toBe(200);
    expect(res.body.data.storeConfig).toMatchObject({
      storeName: 'North Shop',
      storeSlug: 'north-shop',
      whatsappNumber: '+201000000001'
    });
    expect(res.body.data.storeConfig).not.toHaveProperty('tenantId');
    expect(res.body.data.storeConfig).not.toHaveProperty('ownerEmail');
    expect(res.body.data.storeConfig).not.toHaveProperty('id');
  });

  test('products resolve tenant by trusted slug and honor the market visibility allowlist', async () => {
    const res = await request(app)
      .get('/api/v1/tenant/online-store/store/public/north-shop/products?tenant=tenant-b');
    expect(res.status).toBe(200);
    expect(res.body.data.products).toHaveLength(1);
    expect(res.body.data.products[0]).toMatchObject({
      id: 'PUBLIC-1',
      name: 'Published Product',
      price: 125,
      currency: 'EGP',
      stockQty: 4
    });
    expect(res.body.data.products.map(item => item.id)).not.toContain('PRIVATE-1');
  });

  test('inactive and unknown stores are not discoverable by slug', async () => {
    const inactive = await request(app).get('/api/v1/tenant/online-store/store/public/hidden-shop');
    const missing = await request(app).get('/api/v1/tenant/online-store/store/public/not-a-store');
    expect(inactive.status).toBe(404);
    expect(missing.status).toBe(404);
  });

  test('authenticated store configuration and order APIs remain protected', async () => {
    const cases = [
      request(app).get('/api/v1/tenant/online-store/store/config'),
      request(app).put('/api/v1/tenant/online-store/store/config').send({ storeName: 'Changed' }),
      request(app).post('/api/v1/tenant/online-store/store/orders').send({
        storeSlug: 'north-shop',
        customerName: 'Anonymous',
        customerPhone: '01000000000',
        items: [{ itemCode: 'PUBLIC-1', quantity: 1 }]
      }),
      request(app).get('/api/v1/tenant/online-store/store/orders'),
      request(app).patch('/api/v1/tenant/online-store/store/orders/private-order/status').send({ status: 'confirmed' })
    ];
    const responses = await Promise.all(cases);
    responses.forEach(res => expect(res.status).toBe(401));
  });
});

