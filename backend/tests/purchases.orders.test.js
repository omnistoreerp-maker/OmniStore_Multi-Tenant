// Endpoint tests for Purchase Orders and Goods Receipts (M7B).
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');

const PATH = '/api/v1/purchases';
let server;
let dataDir;

registerCleanup(() => [server], () => [dataDir]);

beforeAll(async () => {
  dataDir = makeTempDataDir('purchases-orders');
  server = await startServer(dataDir);
});

const createOrder = async (body) => request(server.app).post(`${PATH}/orders`).send(body);

describe('Purchase Orders CRUD', () => {
  test('POST creates an order in draft status (201)', async () => {
    const res = await createOrder({
      id: 'ORD-100001',
      supplier: 'Cairo Components',
      items: [
        { lineId: 'L1', productId: 'p1', qty: 5, price: 20 },
        { lineId: 'L2', productId: 'p2', qty: 2, price: 150 }
      ]
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toBe('ORD-100001');
    expect(res.body.data.status).toBe('draft');
    expect(res.body.data.total).toBe(400);
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.createdAt).toBeTruthy();
  });

  test('POST without items returns 400', async () => {
    const res = await createOrder({ supplier: 'No Items' });
    expect(res.statusCode).toBe(400);
  });

  test('POST with empty items returns 400', async () => {
    const res = await createOrder({ supplier: 'Empty', items: [] });
    expect(res.statusCode).toBe(400);
  });

  test('POST with invalid line item (negative qty) returns 400', async () => {
    const res = await createOrder({
      supplier: 'Bad Qty',
      items: [{ lineId: 'L1', productId: 'p1', qty: -1, price: 10 }]
    });
    expect(res.statusCode).toBe(400);
  });

  test('POST with missing lineId returns 400', async () => {
    const res = await createOrder({
      supplier: 'No LineId',
      items: [{ productId: 'p1', qty: 1, price: 10 }]
    });
    expect(res.statusCode).toBe(400);
  });

  test('POST with duplicate lineId returns 400', async () => {
    const res = await createOrder({
      supplier: 'Dup LineId',
      items: [
        { lineId: 'L1', productId: 'p1', qty: 1, price: 10 },
        { lineId: 'L1', productId: 'p2', qty: 1, price: 10 }
      ]
    });
    expect(res.statusCode).toBe(400);
  });

  test('POST duplicate order ID returns 400', async () => {
    const res = await createOrder({
      id: 'ORD-100001',
      supplier: 'Dup',
      items: [{ lineId: 'L1', productId: 'p1', qty: 1, price: 10 }]
    });
    expect(res.statusCode).toBe(400);
  });

  test('GET list returns orders with pagination metadata', async () => {
    const res = await request(server.app).get(`${PATH}/orders`);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data.orders)).toBe(true);
    expect(res.body.data.orders.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.data.total).toBe('number');
  });

  test('GET list filters by status', async () => {
    const res = await request(server.app).get(`${PATH}/orders?status=draft`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.orders.every(o => o.status === 'draft')).toBe(true);
  });

  test('GET by id returns the order', async () => {
    const res = await request(server.app).get(`${PATH}/orders/ORD-100001`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.id).toBe('ORD-100001');
    expect(res.body.data.supplier).toBe('Cairo Components');
  });

  test('GET unknown order returns 404', async () => {
    const res = await request(server.app).get(`${PATH}/orders/ORD-000000`);
    expect(res.statusCode).toBe(404);
  });

  test('PUT updates a draft order', async () => {
    const res = await request(server.app)
      .put(`${PATH}/orders/ORD-100001`)
      .send({ supplier: 'Updated Supplier' });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.supplier).toBe('Updated Supplier');
  });

  test('PUT with unknown id returns 404', async () => {
    const res = await request(server.app)
      .put(`${PATH}/orders/ORD-000000`)
      .send({ supplier: 'x' });
    expect(res.statusCode).toBe(404);
  });
});

describe('Purchase Orders status transitions', () => {
  test('POST submit moves draft → submitted', async () => {
    const res = await request(server.app).post(`${PATH}/orders/ORD-100001/submit`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('submitted');
    expect(res.body.data.submittedAt).toBeTruthy();
  });

  test('POST submit on already-submitted order returns 400', async () => {
    const res = await request(server.app).post(`${PATH}/orders/ORD-100001/submit`);
    expect(res.statusCode).toBe(400);
  });

  test('PUT on submitted order returns 400 (only draft can be updated)', async () => {
    const res = await request(server.app)
      .put(`${PATH}/orders/ORD-100001`)
      .send({ supplier: 'Cannot update' });
    expect(res.statusCode).toBe(400);
  });

  test('POST cancel moves submitted → cancelled', async () => {
    const res = await request(server.app).post(`${PATH}/orders/ORD-100001/cancel`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });

  test('POST cancel on already-cancelled order returns 400', async () => {
    const res = await request(server.app).post(`${PATH}/orders/ORD-100001/cancel`);
    expect(res.statusCode).toBe(400);
  });
});

describe('Goods Receipts', () => {
  test('POST creates a receipt against a submitted order (201)', async () => {
    // Create a fresh submitted order
    await createOrder({
      id: 'ORD-100002',
      supplier: 'Delta Electronics',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-100002/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 4 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.receipt.orderId).toBe('ORD-100002');
    expect(res.body.data.receipt.items).toHaveLength(1);
    expect(res.body.data.receipt.items[0].lineId).toBe('L1');
    expect(res.body.data.receipt.items[0].qtyReceived).toBe(4);
    expect(res.body.data.order.status).toBe('partially_received');
  });

  test('POST receipt against draft order returns 400', async () => {
    await createOrder({
      id: 'ORD-100003',
      supplier: 'Draft Order',
      items: [{ lineId: 'L1', productId: 'p1', qty: 1, price: 10 }]
    });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100003/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 1 }] });
    expect(res.statusCode).toBe(400);
  });

  test('POST receipt with qty exceeding remaining returns 400', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 10 }] });
    expect(res.statusCode).toBe(400);
  });

  test('POST receipt with NaN qtyReceived returns 400', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: NaN }] });
    expect(res.statusCode).toBe(400);
  });

  test('POST receipt with Infinity qtyReceived returns 400', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: Infinity }] });
    expect(res.statusCode).toBe(400);
  });

  test('POST receipt with negative qtyReceived returns 400', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: -5 }] });
    expect(res.statusCode).toBe(400);
  });

  test('POST receipt with zero qtyReceived returns 400', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 0 }] });
    expect(res.statusCode).toBe(400);
  });

  test('Concurrent receipts with same idempotencyKey produce only one receipt', async () => {
    await createOrder({
      id: 'ORD-100005',
      supplier: 'Concurrent Test',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-100005/submit`);

    const results = await Promise.all([
      request(server.app)
        .post(`${PATH}/orders/ORD-100005/receipts`)
        .send({ idempotencyKey: 'conc-1', items: [{ lineId: 'L1', qtyReceived: 2 }] }),
      request(server.app)
        .post(`${PATH}/orders/ORD-100005/receipts`)
        .send({ idempotencyKey: 'conc-1', items: [{ lineId: 'L1', qtyReceived: 2 }] }),
    ]);

    // Both concurrent requests with the same key+data receive 201 (idempotent
    // replay returns the same response as the original).
    expect(results.every(r => r.statusCode === 201)).toBe(true);

    // Only one receipt must exist in the database.
    const listRes = await request(server.app).get(`${PATH}/orders/ORD-100005/receipts`);
    expect(listRes.body.data.receipts).toHaveLength(1);
  });

  test('GET list receipts for an order', async () => {
    const res = await request(server.app).get(`${PATH}/orders/ORD-100002/receipts`);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body.data.receipts)).toBe(true);
    expect(res.body.data.receipts.length).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.data.total).toBe('number');
  });

  test('GET receipts for unknown order returns 404', async () => {
    const res = await request(server.app).get(`${PATH}/orders/ORD-000000/receipts`);
    expect(res.statusCode).toBe(404);
  });

  test('POST receipt with idempotencyKey returns duplicate (no new receipt)', async () => {
    await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ idempotencyKey: 'idem-1', items: [{ lineId: 'L1', qtyReceived: 1 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ idempotencyKey: 'idem-1', items: [{ lineId: 'L1', qtyReceived: 1 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.receipt.idempotencyKey).toBe('idem-1');
  });

  test('POST receipt with same idempotencyKey but different items returns 409', async () => {
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-100002/receipts`)
      .send({ idempotencyKey: 'idem-1', items: [{ lineId: 'L1', qtyReceived: 99 }] });
    expect(res.statusCode).toBe(409);
  });

  test('Full receipt moves order to received status with inventoryPostingStatus not_posted', async () => {
    await createOrder({
      id: 'ORD-100004',
      supplier: 'Full Receive',
      items: [{ lineId: 'L1', productId: 'p1', qty: 3, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-100004/submit`);
    const receiptRes = await request(server.app)
      .post(`${PATH}/orders/ORD-100004/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 3 }] });
    expect(receiptRes.statusCode).toBe(201);
    expect(receiptRes.body.data.receipt.inventoryPostingStatus).toBe('not_posted');
    const res = await request(server.app).get(`${PATH}/orders/ORD-100004`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('received');
  });

  test('POST cancel submitted order with existing receipts returns 400', async () => {
    await createOrder({
      id: 'ORD-100006',
      supplier: 'Cancel With Receipts',
      items: [{ lineId: 'L1', productId: 'p1', qty: 5, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-100006/submit`);
    await request(server.app)
      .post(`${PATH}/orders/ORD-100006/receipts`)
      .send({ items: [{ lineId: 'L1', qtyReceived: 2 }] });

    const res = await request(server.app).post(`${PATH}/orders/ORD-100006/cancel`);
    expect(res.statusCode).toBe(400);
  });
});

describe('Receipt concurrency — order-level mutex', () => {
  test('Test A: Concurrent receipts with different keys against same order sum correctly', async () => {
    await createOrder({
      id: 'ORD-200001',
      supplier: 'Concurrent A',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-200001/submit`);

    const results = await Promise.all([
      request(server.app)
        .post(`${PATH}/orders/ORD-200001/receipts`)
        .send({ idempotencyKey: 'key-a', items: [{ lineId: 'L1', qtyReceived: 4 }] }),
      request(server.app)
        .post(`${PATH}/orders/ORD-200001/receipts`)
        .send({ idempotencyKey: 'key-b', items: [{ lineId: 'L1', qtyReceived: 6 }] }),
    ]);

    // Both concurrent receipts with different keys must succeed.
    expect(results.every(r => r.statusCode === 201)).toBe(true);

    // Both receipt records must be preserved.
    const listRes = await request(server.app).get(`${PATH}/orders/ORD-200001/receipts`);
    expect(listRes.body.data.receipts).toHaveLength(2);

    // Order receivedQty must equal the exact sum (4 + 6 = 10).
    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-200001`);
    expect(orderRes.body.data.status).toBe('received');
    expect(orderRes.body.data.items[0].receivedQty).toBe(10);
  });

  test('Test B: Concurrent over-receiving with different keys rejects the excess', async () => {
    await createOrder({
      id: 'ORD-200002',
      supplier: 'Concurrent B',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-200002/submit`);

    const results = await Promise.all([
      request(server.app)
        .post(`${PATH}/orders/ORD-200002/receipts`)
        .send({ idempotencyKey: 'key-c', items: [{ lineId: 'L1', qtyReceived: 6 }] }),
      request(server.app)
        .post(`${PATH}/orders/ORD-200002/receipts`)
        .send({ idempotencyKey: 'key-d', items: [{ lineId: 'L1', qtyReceived: 7 }] }),
    ]);

    // Exactly one receipt must succeed, the other must be rejected.
    const successes = results.filter(r => r.statusCode === 201);
    const failures = results.filter(r => r.statusCode === 400);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].body.message).toContain('exceeds remaining quantity');

    // Order receivedQty must equal only the successful receipt's qty (6).
    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-200002`);
    expect(orderRes.body.data.items[0].receivedQty).toBe(6);
    expect(orderRes.body.data.status).toBe('partially_received');

    // Only one receipt record must exist.
    const listRes = await request(server.app).get(`${PATH}/orders/ORD-200002/receipts`);
    expect(listRes.body.data.receipts).toHaveLength(1);
  });

  test('Test C1: Idempotency — same key + same payload = duplicate replay (201)', async () => {
    await createOrder({
      id: 'ORD-200003',
      supplier: 'Idem C',
      items: [{ lineId: 'L1', productId: 'p1', qty: 5, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-200003/submit`);

    const r1 = await request(server.app)
      .post(`${PATH}/orders/ORD-200003/receipts`)
      .send({ idempotencyKey: 'idem-c', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    expect(r1.statusCode).toBe(201);

    const r2 = await request(server.app)
      .post(`${PATH}/orders/ORD-200003/receipts`)
      .send({ idempotencyKey: 'idem-c', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    expect(r2.statusCode).toBe(201);
    expect(r2.body.data.receipt.idempotencyKey).toBe('idem-c');

    const listRes = await request(server.app).get(`${PATH}/orders/ORD-200003/receipts`);
    expect(listRes.body.data.receipts).toHaveLength(1);
  });

  test('Test C2: Idempotency — same key + different payload = 409 conflict', async () => {
    await createOrder({
      id: 'ORD-200004',
      supplier: 'Idem D',
      items: [{ lineId: 'L1', productId: 'p1', qty: 5, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-200004/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-200004/receipts`)
      .send({ idempotencyKey: 'idem-d', items: [{ lineId: 'L1', qtyReceived: 2 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-200004/receipts`)
      .send({ idempotencyKey: 'idem-d', items: [{ lineId: 'L1', qtyReceived: 99 }] });
    expect(res.statusCode).toBe(409);
  });

  test('Test D: Concurrent receipt and cancellation do not leave inconsistent state', async () => {
    await createOrder({
      id: 'ORD-200005',
      supplier: 'Race D',
      items: [{ lineId: 'L1', productId: 'p1', qty: 5, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-200005/submit`);

    const results = await Promise.all([
      request(server.app)
        .post(`${PATH}/orders/ORD-200005/receipts`)
        .send({ idempotencyKey: 'race-d', items: [{ lineId: 'L1', qtyReceived: 3 }] }),
      request(server.app).post(`${PATH}/orders/ORD-200005/cancel`),
    ]);

    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-200005`);
    const status = orderRes.body.data.status;

    if (status === 'partially_received') {
      // Receipt won: order has receivedQty=3, cancel was rejected.
      expect(orderRes.body.data.items[0].receivedQty).toBe(3);
      const listRes = await request(server.app).get(`${PATH}/orders/ORD-200005/receipts`);
      expect(listRes.body.data.receipts).toHaveLength(1);
    } else if (status === 'cancelled') {
      // Cancel won: order has receivedQty=0, receipt was rejected.
      expect(orderRes.body.data.items[0].receivedQty).toBe(0);
      const listRes = await request(server.app).get(`${PATH}/orders/ORD-200005/receipts`);
      expect(listRes.body.data.receipts).toHaveLength(0);
    } else {
      throw new Error(`Unexpected order status after concurrent receipt+cancel: ${status}`);
    }
  });
});

describe('Received total cumulative arithmetic', () => {
  test('First receipt: quantity 3 → receivedTotal 3', async () => {
    await createOrder({
      id: 'ORD-300001',
      supplier: 'RT First',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-300001/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-300001/receipts`)
      .send({ idempotencyKey: 'rt-1', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(3);
  });

  test('Second partial receipt: quantity 2 → receivedTotal 5', async () => {
    await createOrder({
      id: 'ORD-300002',
      supplier: 'RT Second',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-300002/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-300002/receipts`)
      .send({ idempotencyKey: 'rt-2a', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-300002/receipts`)
      .send({ idempotencyKey: 'rt-2b', items: [{ lineId: 'L1', qtyReceived: 2 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(5);
  });

  test('Third receipt: quantity 1 → receivedTotal 6', async () => {
    await createOrder({
      id: 'ORD-300003',
      supplier: 'RT Third',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-300003/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-300003/receipts`)
      .send({ idempotencyKey: 'rt-3a', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    await request(server.app)
      .post(`${PATH}/orders/ORD-300003/receipts`)
      .send({ idempotencyKey: 'rt-3b', items: [{ lineId: 'L1', qtyReceived: 2 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-300003/receipts`)
      .send({ idempotencyKey: 'rt-3c', items: [{ lineId: 'L1', qtyReceived: 1 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(6);
  });

  test('Multiple order lines accumulate received quantities correctly', async () => {
    await createOrder({
      id: 'ORD-300004',
      supplier: 'RT Multi',
      items: [
        { lineId: 'L1', productId: 'p1', qty: 10, price: 5 },
        { lineId: 'L2', productId: 'p2', qty: 20, price: 10 }
      ]
    });
    await request(server.app).post(`${PATH}/orders/ORD-300004/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-300004/receipts`)
      .send({
        idempotencyKey: 'rt-4',
        items: [
          { lineId: 'L1', qtyReceived: 4 },
          { lineId: 'L2', qtyReceived: 7 }
        ]
      });
    expect(res.statusCode).toBe(201);
    // receivedTotal = 4 + 7 = 11
    expect(res.body.data.order.receivedTotal).toBe(11);
    // per-line receivedQty tracked correctly
    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-300004`);
    const l1 = orderRes.body.data.items.find(i => i.lineId === 'L1');
    const l2 = orderRes.body.data.items.find(i => i.lineId === 'L2');
    expect(l1.receivedQty).toBe(4);
    expect(l2.receivedQty).toBe(7);
  });

  test('Idempotency replay does not increment receivedTotal twice', async () => {
    await createOrder({
      id: 'ORD-300005',
      supplier: 'RT Idem',
      items: [{ lineId: 'L1', productId: 'p1', qty: 10, price: 5 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-300005/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-300005/receipts`)
      .send({ idempotencyKey: 'rt-5', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    const replay = await request(server.app)
      .post(`${PATH}/orders/ORD-300005/receipts`)
      .send({ idempotencyKey: 'rt-5', items: [{ lineId: 'L1', qtyReceived: 3 }] });
    expect(replay.statusCode).toBe(201);
    expect(replay.body.data.receipt.idempotencyKey).toBe('rt-5');

    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-300005`);
    expect(orderRes.body.data.items[0].receivedQty).toBe(3);
    expect(orderRes.body.data.receivedTotal).toBe(3);
  });

  test('Fractional quantity receipt: qtyReceived 0.004 → receivedTotal 0.004', async () => {
    await createOrder({
      id: 'ORD-310001',
      supplier: 'RT Fractional',
      items: [{ lineId: 'L1', productId: 'p1', qty: 1, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-310001/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-310001/receipts`)
      .send({ idempotencyKey: 'rt-f1', items: [{ lineId: 'L1', qtyReceived: 0.004 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(0.004);
    expect(res.body.data.order.items[0].receivedQty).toBe(0.004);
  });

  test('Multiple fractional receipts: 0.004 + 0.004 → receivedTotal 0.008', async () => {
    await createOrder({
      id: 'ORD-310002',
      supplier: 'RT Fractional Multi',
      items: [{ lineId: 'L1', productId: 'p1', qty: 1, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-310002/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-310002/receipts`)
      .send({ idempotencyKey: 'rt-f2a', items: [{ lineId: 'L1', qtyReceived: 0.004 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-310002/receipts`)
      .send({ idempotencyKey: 'rt-f2b', items: [{ lineId: 'L1', qtyReceived: 0.004 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(0.008);
    expect(res.body.data.order.items[0].receivedQty).toBe(0.008);
  });

  test('Mixed integer and fractional: 1 + 0.125 → receivedTotal 1.125', async () => {
    await createOrder({
      id: 'ORD-310003',
      supplier: 'RT Mixed',
      items: [{ lineId: 'L1', productId: 'p1', qty: 2, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-310003/submit`);

    await request(server.app)
      .post(`${PATH}/orders/ORD-310003/receipts`)
      .send({ idempotencyKey: 'rt-f3a', items: [{ lineId: 'L1', qtyReceived: 1 }] });
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-310003/receipts`)
      .send({ idempotencyKey: 'rt-f3b', items: [{ lineId: 'L1', qtyReceived: 0.125 }] });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.order.receivedTotal).toBe(1.125);
    expect(res.body.data.order.items[0].receivedQty).toBe(1.125);
  });

  test('Multiple lines with fractional quantities accumulate correctly', async () => {
    await createOrder({
      id: 'ORD-310004',
      supplier: 'RT Fractional Lines',
      items: [
        { lineId: 'L1', productId: 'p1', qty: 1, price: 10 },
        { lineId: 'L2', productId: 'p2', qty: 1, price: 20 }
      ]
    });
    await request(server.app).post(`${PATH}/orders/ORD-310004/submit`);
    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-310004/receipts`)
      .send({
        idempotencyKey: 'rt-f4',
        items: [
          { lineId: 'L1', qtyReceived: 0.005 },
          { lineId: 'L2', qtyReceived: 0.015 }
        ]
      });
    expect(res.statusCode).toBe(201);
    // receivedTotal = 0.005 + 0.015 = 0.02
    expect(res.body.data.order.receivedTotal).toBeCloseTo(0.02, 6);
    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-310004`);
    const l1 = orderRes.body.data.items.find(i => i.lineId === 'L1');
    const l2 = orderRes.body.data.items.find(i => i.lineId === 'L2');
    expect(l1.receivedQty).toBe(0.005);
    expect(l2.receivedQty).toBe(0.015);
  });

  test('0.1 + 0.2 accumulation reaches 0.3 without over-rejecting second receipt', async () => {
    await createOrder({
      id: 'ORD-320001',
      supplier: 'RT Decimal 03',
      items: [{ lineId: 'L1', productId: 'p1', qty: 0.3, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-320001/submit`);

    const r1 = await request(server.app)
      .post(`${PATH}/orders/ORD-320001/receipts`)
      .send({ idempotencyKey: 'dec-1', items: [{ lineId: 'L1', qtyReceived: 0.1 }] });
    expect(r1.statusCode).toBe(201);

    const r2 = await request(server.app)
      .post(`${PATH}/orders/ORD-320001/receipts`)
      .send({ idempotencyKey: 'dec-2', items: [{ lineId: 'L1', qtyReceived: 0.2 }] });
    expect(r2.statusCode).toBe(201);

    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-320001`);
    expect(orderRes.body.data.items[0].receivedQty).toBeCloseTo(0.3, 6);
    expect(orderRes.body.data.receivedTotal).toBeCloseTo(0.3, 6);
    expect(orderRes.body.data.status).toBe('received');
  });

  test('Small-quantity over-receiving: order 0.0000000001, receipt 0.000000001 must be rejected', async () => {
    await createOrder({
      id: 'ORD-330001',
      supplier: 'RT Small Over',
      items: [{ lineId: 'L1', productId: 'p1', qty: 0.0000000001, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-330001/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-330001/receipts`)
      .send({ idempotencyKey: 'small-over', items: [{ lineId: 'L1', qtyReceived: 0.000000001 }] });
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('exceeds remaining quantity');
  });

  test('Small-quantity valid receipt: order 0.0000000001, receipt exactly 0.0000000001 must succeed', async () => {
    await createOrder({
      id: 'ORD-330002',
      supplier: 'RT Small Valid',
      items: [{ lineId: 'L1', productId: 'p1', qty: 0.0000000001, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-330002/submit`);

    const res = await request(server.app)
      .post(`${PATH}/orders/ORD-330002/receipts`)
      .send({ idempotencyKey: 'small-valid', items: [{ lineId: 'L1', qtyReceived: 0.0000000001 }] });
    expect(res.statusCode).toBe(201);

    const orderRes = await request(server.app).get(`${PATH}/orders/ORD-330002`);
    expect(orderRes.body.data.items[0].receivedQty).toBeCloseTo(0.0000000001, 12);
    expect(orderRes.body.data.receivedTotal).toBeCloseTo(0.0000000001, 12);
    expect(orderRes.body.data.status).toBe('received');
  });

  test('Precision cases: 0.004+0.004=0.008, 1.125+2.375=3.5, 0.1+0.2=0.3 within tolerance', async () => {
    // 0.004 + 0.004 = 0.008
    await createOrder({
      id: 'ORD-340001',
      supplier: 'RT Prec 1',
      items: [{ lineId: 'L1', productId: 'p1', qty: 0.008, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-340001/submit`);
    await request(server.app).post(`${PATH}/orders/ORD-340001/receipts`).send({ idempotencyKey: 'p-1a', items: [{ lineId: 'L1', qtyReceived: 0.004 }] });
    const r1 = await request(server.app).post(`${PATH}/orders/ORD-340001/receipts`).send({ idempotencyKey: 'p-1b', items: [{ lineId: 'L1', qtyReceived: 0.004 }] });
    expect(r1.statusCode).toBe(201);
    const o1 = await request(server.app).get(`${PATH}/orders/ORD-340001`);
    expect(o1.body.data.items[0].receivedQty).toBeCloseTo(0.008, 10);

    // 1.125 + 2.375 = 3.5
    await createOrder({
      id: 'ORD-340002',
      supplier: 'RT Prec 2',
      items: [{ lineId: 'L1', productId: 'p1', qty: 3.5, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-340002/submit`);
    await request(server.app).post(`${PATH}/orders/ORD-340002/receipts`).send({ idempotencyKey: 'p-2a', items: [{ lineId: 'L1', qtyReceived: 1.125 }] });
    const r2 = await request(server.app).post(`${PATH}/orders/ORD-340002/receipts`).send({ idempotencyKey: 'p-2b', items: [{ lineId: 'L1', qtyReceived: 2.375 }] });
    expect(r2.statusCode).toBe(201);
    const o2 = await request(server.app).get(`${PATH}/orders/ORD-340002`);
    expect(o2.body.data.items[0].receivedQty).toBeCloseTo(3.5, 10);
    expect(o2.body.data.status).toBe('received');

    // 0.1 + 0.2 = 0.3 (already covered by test '0.1 + 0.2 accumulation...', re-verify here)
    await createOrder({
      id: 'ORD-340003',
      supplier: 'RT Prec 3',
      items: [{ lineId: 'L1', productId: 'p1', qty: 0.3, price: 10 }]
    });
    await request(server.app).post(`${PATH}/orders/ORD-340003/submit`);
    await request(server.app).post(`${PATH}/orders/ORD-340003/receipts`).send({ idempotencyKey: 'p-3a', items: [{ lineId: 'L1', qtyReceived: 0.1 }] });
    const r3 = await request(server.app).post(`${PATH}/orders/ORD-340003/receipts`).send({ idempotencyKey: 'p-3b', items: [{ lineId: 'L1', qtyReceived: 0.2 }] });
    expect(r3.statusCode).toBe(201);
    const o3 = await request(server.app).get(`${PATH}/orders/ORD-340003`);
    expect(o3.body.data.items[0].receivedQty).toBeCloseTo(0.3, 6);
    expect(o3.body.data.status).toBe('received');
  });
});
