import { openShipmentDatabase } from './shipment-database';

const database = openShipmentDatabase();
database.close();
console.log('Shipment database is ready.');
