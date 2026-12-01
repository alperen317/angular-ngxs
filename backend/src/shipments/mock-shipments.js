// @ts-check

const { shipmentStatuses } = require('./shipment.model');

const defaultShipmentCount = 100;
const maxShipmentCount = 10_000;
const hour = 60 * 60 * 1000;
const statuses = Object.values(shipmentStatuses);
const cities = ['Ankara', 'Bursa', 'Izmir', 'Konya', 'Istanbul', 'Antalya', 'Eskisehir'];

/** @type {Readonly<Record<import('./shipment.model').ShipmentStatus, readonly import('./shipment.model').ShipmentStatus[]>>} */
const statusPaths = {
  PREPARING: [shipmentStatuses.PREPARING],
  IN_TRANSIT: [shipmentStatuses.PREPARING, shipmentStatuses.IN_TRANSIT],
  DELAYED: [shipmentStatuses.PREPARING, shipmentStatuses.IN_TRANSIT, shipmentStatuses.DELAYED],
  DELIVERED: [shipmentStatuses.PREPARING, shipmentStatuses.IN_TRANSIT, shipmentStatuses.DELIVERED],
};

/**
 * @param {string | undefined} configuredCount
 * @param {readonly Omit<import('./shipment.model').Shipment, 'estimatedDeliveryAt'>[]} sampleShipments
 * @returns {import('./shipment.model').ShipmentDetail[]}
 */
function generateMockShipments(configuredCount, sampleShipments) {
  const count = configuredCount === undefined ? defaultShipmentCount : Number(configuredCount);
  if (!Number.isInteger(count) || count < sampleShipments.length || count > maxShipmentCount) {
    throw new RangeError(
      `MOCK_SHIPMENT_COUNT must be an integer between ${sampleShipments.length} and ${maxShipmentCount}.`,
    );
  }

  const generatedShipments = Array.from({ length: count - sampleShipments.length }, (_, index) => ({
    id: `shipment-mock-${index + 1}`,
    trackingNumber: `SHP-${3001 + index}`,
    originWarehouseId: `warehouse-${1 + (Math.floor(index / statuses.length) % 2)}`,
    destinationCity: cities[index % cities.length],
    status: statuses[index % statuses.length],
  }));

  const now = Date.now();
  return [...sampleShipments, ...generatedShipments].map((shipment, index) => {
    const { id, status } = shipment;
    const statusPath = statusPaths[status];
    const hoursFromNow = 2 + (index % 72);
    const latestChange = now - hoursFromNow * hour;
    let estimatedDelivery = now + hoursFromNow * hour;
    if (status === shipmentStatuses.DELAYED) {
      estimatedDelivery = latestChange - 2 * hour;
    } else if (status === shipmentStatuses.DELIVERED) {
      estimatedDelivery = latestChange + hour;
    }
    const history = statusPath.map((toStatus, eventIndex) => ({
      id: eventIndex === 0 ? `${id}-created` : `${id}-event-${eventIndex}`,
      fromStatus: statusPath[eventIndex - 1] ?? null,
      toStatus,
      changedAt: new Date(latestChange - (statusPath.length - 1 - eventIndex) * 8 * hour).toISOString(),
    }));

    return {
      ...shipment,
      estimatedDeliveryAt: new Date(estimatedDelivery).toISOString(),
      archivedAt: null,
      version: 1,
      history,
    };
  });
}

module.exports = { generateMockShipments };
