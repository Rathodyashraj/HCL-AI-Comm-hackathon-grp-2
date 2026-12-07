import { z } from 'zod';
import { quantitySchema, skuSchema } from '../catalog/catalog.schemas.js';

// The client only sends SKU and quantity. Prices are always read on the server.
export const skuParamsSchema = z.object({ sku: skuSchema });
export const setQuantitySchema = z.object({ quantity: quantitySchema });
export const addItemSchema = z.object({ sku: skuSchema, quantity: quantitySchema });
