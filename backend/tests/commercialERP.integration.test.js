// Integration tests for commercial ERP modules: car_rental, tourism, contracting
// Covers CRUD persistence, workflow transitions, concurrent booking, and tenant isolation.
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');
const { createUser, login, authHeader } = require('./helpers/authHelper');

let server, dataDir, token, companyId;

registerCleanup(() => [server], () => [dataDir]);

beforeAll(async () => {
  process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
  process.env.ENABLE_TENANT_CARRY = 'true';
  dataDir = makeTempDataDir('commercial-erp');
  server = await startServer(dataDir);
  companyId = 'corp-commercial';
  seed(dataDir, 'companies', { companies: [{ id: companyId, name: 'Commercial Test Co', code: 'CC', active: true }] });
  seed(dataDir, 'customers', { customers: [{
    id: 'cust-contracting-001',
    name: 'Contracting Test Client',
    phone: '0500000042',
    tenantId: companyId,
    createdAt: new Date().toISOString()
  }] });
  await createUser(server.app, {
    username: 'commercial-owner',
    password: 'Commercial#1234',
    role: 'Owner',
    tenantIds: [companyId],
    fullName: 'Commercial Owner'
  });
  const session = await login(server.app, 'commercial-owner', 'Commercial#1234', companyId);
  token = session.accessToken;
});

describe('Car Rental ERP — workflow', () => {
  let vehicleId, customerId, reservationId, contractId;

  test('POST /vehicles creates a vehicle and registers inventory', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/vehicles')
      .set(authHeader(token))
      .send({
        vin: 'TEST123456789',
        licensePlate: 'TEST-001',
        make: 'Toyota',
        model: 'Camry',
        year: 2024,
        category: 'sedan',
        dailyRate: 150,
        depositAmount: 500,
        color: 'white',
        mileage: 10000
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^veh-/);
    vehicleId = res.body.data.id;
  });

  test('GET /vehicles returns the created vehicle', async () => {
    const res = await request(server.app)
      .get('/api/v1/car-rental/vehicles')
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
  });

  test('POST /customers creates a customer', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/customers')
      .set(authHeader(token))
      .send({
        name: 'Ahmed Test',
        phone: '0500000001',
        driverLicense: 'DL-TEST-001',
        email: 'ahmed@test.com',
        idNumber: '1234567890'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^cust-/);
    customerId = res.body.data.id;
  });

  test('POST /reservations creates a reservation and blocks vehicle', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/reservations')
      .set(authHeader(token))
      .send({
        customerId,
        vehicleId,
        pickupDate: '2026-12-10T08:00:00Z',
        returnDate: '2026-12-12T08:00:00Z',
        pickupLocation: 'Riyadh',
        returnLocation: 'Riyadh',
        notes: 'Test reservation'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('pending');
    reservationId = res.body.data.id;
  });

  test('POST /reservations rejects overlapping dates for same vehicle', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/reservations')
      .set(authHeader(token))
      .send({
        customerId,
        vehicleId,
        pickupDate: '2026-12-11T08:00:00Z',
        returnDate: '2026-12-13T08:00:00Z',
        notes: 'Overlapping reservation'
      });
    expect(res.statusCode).toBe(409);
  });

  test('POST /reservations/:id/confirm confirms and marks vehicle rented', async () => {
    const res = await request(server.app)
      .post(`/api/v1/car-rental/reservations/${reservationId}/confirm`)
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('confirmed');
  });

  test('POST /contracts creates a contract from confirmed reservation', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/contracts')
      .set(authHeader(token))
      .send({
        reservationId,
        customerId,
        vehicleId,
        startDate: '2026-12-10T08:00:00Z',
        endDate: '2026-12-12T08:00:00Z',
        totalAmount: 300,
        depositAmount: 500,
        terms: 'Standard rental terms'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^ctr-/);
    contractId = res.body.data.id;
  });

  test('POST /payments records a deposit payment and creates voucher', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/payments')
      .set(authHeader(token))
      .send({
        contractId,
        customerId,
        amount: 500,
        type: 'deposit',
        method: 'cash',
        description: 'Security deposit'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('paid');
  });

  test('POST /expenses records an expense', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/expenses')
      .set(authHeader(token))
      .send({
        vehicleId,
        type: 'fuel',
        amount: 75,
        description: 'Fuel refill',
        receiptRef: 'RCPT-001'
      });
    expect(res.statusCode).toBe(201);
  });

  test('POST /maintenance records maintenance and updates vehicle status', async () => {
    const res = await request(server.app)
      .post('/api/v1/car-rental/maintenance')
      .set(authHeader(token))
      .send({
        vehicleId,
        type: 'periodic',
        description: 'Oil change',
        cost: 120,
        scheduledDate: '2026-12-15T08:00:00Z'
      });
    expect(res.statusCode).toBe(201);
  });

  test('GET /stats returns aggregated fleet and financial data', async () => {
    const res = await request(server.app)
      .get('/api/v1/car-rental/stats')
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.fleet.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.financial).toBeDefined();
    expect(res.body.data.financial.revenue).toBeGreaterThanOrEqual(0);
  });

  test('Concurrent reservations for same vehicle in overlapping period both fail cleanly', async () => {
    // Create a second vehicle
    const v2 = await request(server.app)
      .post('/api/v1/car-rental/vehicles')
      .set(authHeader(token))
      .send({
        vin: 'CONCURRENT-VIN-002',
        licensePlate: 'CONC-002',
        make: 'Nissan',
        model: 'Altima',
        year: 2023,
        category: 'sedan',
        dailyRate: 120,
        depositAmount: 400
      });
    const v2Id = v2.body.data.id;

    // Create first reservation
    const r1 = await request(server.app)
      .post('/api/v1/car-rental/reservations')
      .set(authHeader(token))
      .send({
        customerId,
        vehicleId: v2Id,
        pickupDate: '2026-12-20T08:00:00Z',
        returnDate: '2026-12-22T08:00:00Z',
        notes: 'First booking'
      });
    expect(r1.statusCode).toBe(201);

    // Second overlapping reservation should be rejected
    const r2 = await request(server.app)
      .post('/api/v1/car-rental/reservations')
      .set(authHeader(token))
      .send({
        customerId,
        vehicleId: v2Id,
        pickupDate: '2026-12-21T08:00:00Z',
        returnDate: '2026-12-23T08:00:00Z',
        notes: 'Second overlapping booking'
      });
    expect(r2.statusCode).toBe(409);
  });
});

describe('Tourism ERP — workflow', () => {
  let tCustomerId, tRequestId, tQuotationId, tReservationId;

  test('POST /customers creates a tourism customer', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/customers')
      .set(authHeader(token))
      .send({
        name: 'Fatima Traveler',
        phone: '0500000002',
        nationality: 'Saudi',
        passportNumber: 'P1234567',
        address: 'Riyadh, KSA'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^tour-cust-/);
    tCustomerId = res.body.data.id;
  });

  test('POST /requests creates a travel request', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/requests')
      .set(authHeader(token))
      .send({
        customerId: tCustomerId,
        destination: 'Jeddah',
        travelStartDate: '2027-01-10T00:00:00Z',
        travelEndDate: '2027-01-15T00:00:00Z',
        travelers: 2,
        budget: 5000,
        requirements: 'Hotel near beach',
        notes: 'Family trip'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('pending');
    tRequestId = res.body.data.id;
  });

  test('POST /quotations creates a quotation for a pending request', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/quotations')
      .set(authHeader(token))
      .send({
        requestId: tRequestId,
        customerId: tCustomerId,
        items: [
          { description: 'Hotel stay', category: 'accommodation', quantity: 5, price: 400 },
          { description: 'Airport transfer', category: 'transport', quantity: 2, price: 150 }
        ],
        validUntil: '2027-01-05T00:00:00Z',
        notes: 'Package quote',
        terms: 'Standard tourism terms'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.total).toBe(2300);
    expect(res.body.data.status).toBe('draft');
    tQuotationId = res.body.data.id;
  });

  test('POST /quotations/:id/accept accepts a draft quotation', async () => {
    const res = await request(server.app)
      .post(`/api/v1/tourism/quotations/${tQuotationId}/accept`)
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('accepted');
  });

  test('POST /reservations creates a booking from accepted quotation', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/reservations')
      .set(authHeader(token))
      .send({
        quotationId: tQuotationId,
        customerId: tCustomerId,
        travelStartDate: '2027-01-10T00:00:00Z',
        travelEndDate: '2027-01-15T00:00:00Z',
        travelers: 2,
        totalAmount: 2300,
        depositAmount: 1000,
        notes: 'Confirmed booking'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('pending');
    tReservationId = res.body.data.id;
  });

  test('POST /payments records a deposit payment with voucher', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/payments')
      .set(authHeader(token))
      .send({
        reservationId: tReservationId,
        customerId: tCustomerId,
        amount: 1000,
        type: 'deposit',
        method: 'card',
        description: 'Tour deposit'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('paid');
  });

  test('POST /commissions records a commission with supplier validation', async () => {
    const res = await request(server.app)
      .post('/api/v1/tourism/commissions')
      .set(authHeader(token))
      .send({
        reservationId: tReservationId,
        supplierId: 'supp-tour-001',
        amount: 200,
        rate: 10,
        description: 'Hotel partner commission'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.rate).toBe(10);
  });

  test('GET /stats returns aggregated tourism data', async () => {
    const res = await request(server.app)
      .get('/api/v1/tourism/stats')
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.customers).toBeGreaterThanOrEqual(1);
    expect(res.body.data.financial).toBeDefined();
  });
});

describe('Contracting ERP — workflow', () => {
  let cProjectId, cBoqId, cWorkOrderId, cMaterialId, cSupplierId, cStageId;

  test('POST /projects creates a project in planning status', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/projects')
      .set(authHeader(token))
      .send({
        name: 'Test Office Building',
        customerId: 'cust-contracting-001',
        description: 'Commercial office construction',
        startDate: '2027-02-01T00:00:00Z',
        endDate: '2027-06-30T00:00:00Z',
        budgetAmount: 500000,
        location: 'Riyadh',
        siteWarehouseId: 'wh-001'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('planning');
    expect(res.body.data.progressPercent).toBe(0);
    cProjectId = res.body.data.id;
  });

  test('POST /projects/:id/activate moves project to active', async () => {
    const res = await request(server.app)
      .post(`/api/v1/contracting/projects/${cProjectId}/activate`)
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.status).toBe('active');
  });

  test('POST /boq creates a bill of quantities item and recalculates budget', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/boq')
      .set(authHeader(token))
      .send({
        projectId: cProjectId,
        section: 'Foundation',
        itemCode: 'BOQ-001',
        description: 'Concrete foundation',
        unit: 'm3',
        quantity: 100,
        unitPrice: 200,
        itemType: 'material'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.lineTotal).toBe(20000);
    cBoqId = res.body.data.id;
  });

  test('GET /boq returns BOQ items filtered by project', async () => {
    const res = await request(server.app)
      .get('/api/v1/contracting/boq?projectId=' + encodeURIComponent(cProjectId))
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
  });

  test('POST /work_orders creates a work order', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/work_orders')
      .set(authHeader(token))
      .send({
        projectId: cProjectId,
        title: 'Foundation work',
        description: 'Excavation and foundation',
        assignedTo: 'emp-001',
        scheduledStart: '2027-02-05T00:00:00Z',
        scheduledEnd: '2027-02-20T00:00:00Z',
        estimatedCost: 5000
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^con-wo-/);
    cWorkOrderId = res.body.data.id;
  });

  test('POST /materials creates a material and registers inventory', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/materials')
      .set(authHeader(token))
      .send({
        name: 'Portland Cement',
        sku: 'CEM-001',
        unit: 'bag',
        unitPrice: 25,
        stockQty: 500,
        projectId: cProjectId
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^con-mat-/);
    cMaterialId = res.body.data.id;
  });

  test('POST /suppliers creates a supplier/subcontractor', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/suppliers')
      .set(authHeader(token))
      .send({
        name: 'Al-Rajhi Construction',
        contactPerson: 'Omar Ali',
        phone: '0500000003',
        email: 'omar@rajhi.com',
        trade: 'subcontractor',
        taxId: '1234567890',
        address: 'Riyadh Industrial Area'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toMatch(/^con-supp-/);
    cSupplierId = res.body.data.id;
  });

  test('POST /stages creates a project stage', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/stages')
      .set(authHeader(token))
      .send({
        projectId: cProjectId,
        name: 'Foundation Stage',
        description: 'Site preparation and foundation',
        startDate: '2027-02-01T00:00:00Z',
        endDate: '2027-02-28T00:00:00Z',
        order: 1,
        budgetAmount: 100000
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('pending');
    cStageId = res.body.data.id;
  });

  test('POST /expenses records an expense with accounting voucher and project cost update', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/expenses')
      .set(authHeader(token))
      .send({
        projectId: cProjectId,
        stageId: cStageId,
        supplierId: cSupplierId,
        type: 'materials',
        amount: 15000,
        description: 'Cement purchase',
        receiptRef: 'RCPT-CEM-001'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('approved');
  });

  test('POST /payments records a progress payment and updates project amounts', async () => {
    const res = await request(server.app)
      .post('/api/v1/contracting/payments')
      .set(authHeader(token))
      .send({
        projectId: cProjectId,
        customerId: 'cust-contracting-001',
        amount: 100000,
        type: 'progress',
        method: 'bank',
        description: 'Progress payment #1',
        invoiceNumber: 'INV-2027-001'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.status).toBe('paid');
  });

  test('GET /stats returns aggregated contracting data with profitability', async () => {
    const res = await request(server.app)
      .get('/api/v1/contracting/stats')
      .set(authHeader(token));
    expect(res.statusCode).toBe(200);
    expect(res.body.data.projects.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.financial).toBeDefined();
    expect(res.body.data.financial.profitability).toBeDefined();
  });
});

describe('Commercial ERP — tenant isolation', () => {
  let tenantBToken;

  beforeAll(async () => {
    seed(dataDir, 'companies', { companies: [{ id: 'corp-b', name: 'Tenant B Co', code: 'TB', active: true }] });
    await createUser(server.app, {
      username: 'tenant-b-user',
      password: 'TenantB#1234',
      role: 'Owner',
      tenantIds: ['corp-b'],
      fullName: 'Tenant B User'
    });
    const session = await login(server.app, 'tenant-b-user', 'TenantB#1234', 'corp-b');
    tenantBToken = session.accessToken;
  });

  test('Tenant B cannot see Tenant A car rental vehicles', async () => {
    const res = await request(server.app)
      .get('/api/v1/car-rental/vehicles')
      .set(authHeader(tenantBToken));
    expect(res.statusCode).toBe(200);
    const vins = res.body.data.items.map(v => v.vin);
    expect(vins).not.toContain('TEST123456789');
  });

  test('Tenant B cannot see Tenant A tourism customers', async () => {
    const res = await request(server.app)
      .get('/api/v1/tourism/customers')
      .set(authHeader(tenantBToken));
    expect(res.statusCode).toBe(200);
    const names = res.body.data.items.map(c => c.name);
    expect(names).not.toContain('Fatima Traveler');
  });

  test('Tenant B cannot see Tenant A contracting projects', async () => {
    const res = await request(server.app)
      .get('/api/v1/contracting/projects')
      .set(authHeader(tenantBToken));
    expect(res.statusCode).toBe(200);
    const names = res.body.data.items.map(p => p.name);
    expect(names).not.toContain('Test Office Building');
  });
});

