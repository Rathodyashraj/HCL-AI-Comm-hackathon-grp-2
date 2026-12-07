// Split delivery (pure). When the quantity is above stock, what is in stock ships now and the
// rest ships later, dated today + the item's lead time. Dates are UTC-midnight Date objects.
import { addDays } from '../../utils/dates.js';

/**
 * @returns { shipNowQty, shipLaterQty, laterDate (Date|null), lateForRequiredBy }
 *          lateForRequiredBy is true when the later part arrives after the required-by date.
 */
export function splitDelivery({ quantity, stock, leadTimeDays, today, requiredBy }) {
  const shipNowQty = Math.min(Math.max(stock, 0), quantity);
  const shipLaterQty = quantity - shipNowQty;
  const laterDate = shipLaterQty > 0 ? addDays(today, leadTimeDays) : null;
  return {
    shipNowQty,
    shipLaterQty,
    laterDate,
    lateForRequiredBy: Boolean(laterDate && requiredBy && laterDate > requiredBy),
  };
}
