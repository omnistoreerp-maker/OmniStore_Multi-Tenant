'use strict';

const { success, error } = require('../utils/apiResponse');
const catalogMetadata = require('../services/catalogMetadata.service');
const logger = require('../utils/logger');

function getServiceCatalog(req, res) {
  try {
    const summary = catalogMetadata.getCatalogSummary();
    const activities = catalogMetadata.getAllActivities();
    success(res, {
      activities,
      summary,
      message: 'Service catalog retrieved'
    }, 'Service catalog retrieved');
  } catch (err) {
    logger.error('services.getServiceCatalog error:', err.message);
    error(res, 'Failed to retrieve service catalog', 500, { code: 'CATALOG_UNAVAILABLE' });
  }
}

function getActivityById(req, res) {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return error(res, 'Activity ID is required', 400, { code: 'ACTIVITY_NOT_FOUND' });
    const activity = catalogMetadata.getActivity(id);
    if (!activity) return error(res, 'Activity not found', 404, { code: 'ACTIVITY_NOT_FOUND' });
    success(res, { activity }, 'Activity retrieved');
  } catch (err) {
    logger.error('services.getActivityById error:', err.message);
    error(res, 'Failed to retrieve activity', 500, { code: 'CATALOG_UNAVAILABLE' });
  }
}

module.exports = {
  getServiceCatalog,
  getActivityById
};
