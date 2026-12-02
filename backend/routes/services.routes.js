'use strict';

const router = require('express').Router();
const ctrl = require('../controllers/services.controller');

// @openapi
// /api/v1/services/catalog:
//   get:
//     tags: [Services]
//     summary: Service catalog metadata
//     description: Returns the 44 classified service activities with scope
//       (public/tenant/master/internal), status and destination URLs.
//     responses:
//       200:
//         description: Service catalog retrieved
router.get('/catalog', ctrl.getServiceCatalog);
router.get('/activity/:id', ctrl.getActivityById);

router.post('/catalog', (req, res) => error(res, 'Not found', 404));
router.put('/catalog', (req, res) => error(res, 'Not found', 404));
router.patch('/catalog', (req, res) => error(res, 'Not found', 404));
router.delete('/catalog', (req, res) => error(res, 'Not found', 404));

module.exports = router;
