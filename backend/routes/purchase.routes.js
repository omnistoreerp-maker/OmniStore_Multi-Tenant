const router = require('express').Router();
const ctrl = require('../controllers/purchase.controller');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission, requirePermissionIfAuth } = require('../middleware/authorize');

/**
 * @openapi
 * /api/v1/purchases/stats:
 *   get:
 *     tags: [Purchases]
 *     summary: Get purchase statistics
 *     description: Returns purchase count and totals
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: Statistics retrieved
 *       401:
 *         description: Authentication required
 */
router.get('/stats', requirePermission('purchases.view'), asyncHandler(ctrl.getStats));

/**
 * @openapi
 * /api/v1/purchases:
 *   get:
 *     tags: [Purchases]
 *     summary: List purchases
 *     description: Returns paginated list of purchase orders
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: search
 *         in: query
 *         schema:
 *           type: string
 *       - name: supplierName
 *         in: query
 *         schema:
 *           type: string
 *       - name: status
 *         in: query
 *         schema:
 *           type: string
 *       - name: page
 *         in: query
 *         schema:
 *           type: integer
 *       - name: limit
 *         in: query
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Purchases retrieved
 *       401:
 *         description: Authentication required
 *   post:
 *     tags: [Purchases]
 *     summary: Create purchase
 *     description: Create a new purchase order
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Purchase'
 *     responses:
 *       201:
 *         description: Purchase created
 *       400:
 *         description: Validation error
 *       401:
 *         description: Authentication required
 */
router.get('/', requirePermission('purchases.view'), asyncHandler(ctrl.list));
router.post('/', requirePermission('purchases.create'), asyncHandler(ctrl.create));

/**
 * @openapi
 * /api/v1/purchases/orders:
 *   get:
 *     tags: [Purchases]
 *     summary: List purchase orders
 *     description: Returns paginated list of purchase orders with status, supplier, and date filtering
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: status
 *         in: query
 *         schema: { type: string }
 *       - name: supplier
 *         in: query
 *         schema: { type: string }
 *       - name: branch
 *         in: query
 *         schema: { type: string }
 *       - name: page
 *         in: query
 *         schema: { type: integer }
 *       - name: limit
 *         in: query
 *         schema: { type: integer }
 *     responses:
 *       200:
 *         description: Purchase orders retrieved
 *   post:
 *     tags: [Purchases]
 *     summary: Create purchase order
 *     description: Create a new purchase order in draft status
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               id: { type: string }
 *               supplier: { type: string }
 *               supplierId: { type: string }
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [productId, qty, price, lineId]
 *                   properties:
 *                     lineId: { type: string }
 *                     productId: { type: string }
 *                     qty: { type: number }
 *                     price: { type: number }
 *     responses:
 *       201:
 *         description: Purchase order created
 *       400:
 *         description: Validation error
 */
router.get('/orders', requirePermissionIfAuth('purchases.view'), asyncHandler(ctrl.listOrders));
router.post('/orders', requirePermissionIfAuth('purchases.create'), asyncHandler(ctrl.createOrder));

/**
 * @openapi
 * /api/v1/purchases/orders/{id}:
 *   get:
 *     tags: [Purchases]
 *     summary: Get purchase order by ID
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Purchase order retrieved
 *       404:
 *         description: Purchase order not found
 *   put:
 *     tags: [Purchases]
 *     summary: Update purchase order (draft only)
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Purchase order updated
 *       400:
 *         description: Order not in draft status
 *       404:
 *         description: Purchase order not found
 */
router.get('/orders/:id', requirePermissionIfAuth('purchases.view'), asyncHandler(ctrl.getOrderById));
router.put('/orders/:id', requirePermissionIfAuth('purchases.edit'), asyncHandler(ctrl.updateOrder));

/**
 * @openapi
 * /api/v1/purchases/orders/{id}/submit:
 *   post:
 *     tags: [Purchases]
 *     summary: Submit purchase order (draft → submitted)
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Purchase order submitted
 *       400:
 *         description: Order not in draft status
 *       404:
 *         description: Purchase order not found
 */
router.post('/orders/:id/submit', requirePermissionIfAuth('purchases.edit'), asyncHandler(ctrl.submitOrder));

/**
 * @openapi
 * /api/v1/purchases/orders/{id}/cancel:
 *   post:
 *     tags: [Purchases]
 *     summary: Cancel purchase order
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Purchase order cancelled
 *       400:
 *         description: Order cannot be cancelled
 *       404:
 *         description: Purchase order not found
 */
router.post('/orders/:id/cancel', requirePermissionIfAuth('purchases.edit'), asyncHandler(ctrl.cancelOrder));

/**
 * @openapi
 * /api/v1/purchases/orders/{id}/receipts:
 *   get:
 *     tags: [Purchases]
 *     summary: List goods receipts for a purchase order
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Goods receipts retrieved
 *   post:
 *     tags: [Purchases]
 *     summary: Create goods receipt (partial or full)
 *     description: Record goods received against a purchase order. Supports idempotency via idempotencyKey.
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items]
 *             properties:
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [lineId, qtyReceived]
 *                   properties:
 *                     lineId: { type: string }
 *                     qtyReceived: { type: number }
 *               idempotencyKey: { type: string }
 *               receivedBy: { type: string }
 *     responses:
 *       201:
 *         description: Goods receipt created
 *       400:
 *         description: Validation error
 *       409:
 *         description: IdempotencyKey conflict
 *       404:
 *         description: Purchase order not found
 */
router.get('/orders/:id/receipts', requirePermissionIfAuth('purchases.view'), asyncHandler(ctrl.listReceipts));
router.post('/orders/:id/receipts', requirePermissionIfAuth('purchases.create'), asyncHandler(ctrl.createReceipt));

router.get('/:id', requirePermission('purchases.view'), asyncHandler(ctrl.getById));
router.put('/:id', requirePermission('purchases.edit'), asyncHandler(ctrl.update));
router.delete('/:id', requirePermission('purchases.delete'), asyncHandler(ctrl.remove));

module.exports = router;