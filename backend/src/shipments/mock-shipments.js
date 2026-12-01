// @ts-check

const { shipmentStatuses } = require('./shipment.model');

const defaultShipmentCount = 100;
const maxShipmentCount = 10_000;
const statuses = Object.values(shipmentStatuses);
const cities = ['Ankara', 'Bursa', 'Izmir', 'Konya', 'Istanbul', 'Antalya', 'Eskisehir'];

/**
 * @param {string | undefined} configuredCount
 * @param {readonly import('./shipment.model').Shipment[]} sampleShipments
 * @returns {import('./shipment.model').Shipment[]}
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
    estimatedDeliveryAt: new Date(Date.UTC(2026, 11, 1 + (index % 30), 8 + (index % 10))).toISOString(),
    status: statuses[index % statuses.length],
  }));

  return [...sampleShipments, ...generatedShipments];
}

module.exports = { generateMockShipments };
