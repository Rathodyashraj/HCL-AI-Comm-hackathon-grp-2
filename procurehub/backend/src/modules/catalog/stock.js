// Stock rules (pure). Threshold comes from config: IN_STOCK at 20 or more, LOW_STOCK 1 to 19.
import { business } from '../../config/business.js';

export function stockStatus(stock, threshold = business.lowStockThreshold) {
  if (stock <= 0) return 'OUT_OF_STOCK';
  if (stock < threshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

/** How much of a quantity can ship from stock now, and how many units are short. */
export function availability(stock, quantity) {
  const availableNow = Math.min(Math.max(stock, 0), quantity);
  return { availableNow, shortBy: quantity - availableNow };
}
