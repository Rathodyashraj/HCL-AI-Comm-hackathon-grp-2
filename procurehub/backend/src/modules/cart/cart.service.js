import { withOrg } from '../../db/withOrg.js';
import { business } from '../../config/business.js';
import { AppError, ErrorCode } from '../../utils/errors.js';
import { loadPricingContext, priceLines, pricedOrderToJson } from '../catalog/priceBook.js';

/** The user's cart, created on first use. */
async function cartFor(tx, user) {
  return tx.cart.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, organizationId: user.organizationId },
    include: { items: { orderBy: { addedAt: 'asc' } } },
  });
}

async function assertActiveItem(tx, sku) {
  const item = await tx.catalogItem.findUnique({ where: { sku }, select: { status: true } });
  if (item?.status !== 'ACTIVE') {
    throw new AppError(ErrorCode.NOT_FOUND, `Item ${sku} is not in the catalogue.`, 404);
  }
}

/** Cart with every price, total and GST computed fresh on the server. */
async function pricedCart(tx, user) {
  const cart = await cartFor(tx, user);
  const ctx = await loadPricingContext(tx, user.organizationId);
  const order = await priceLines(
    tx,
    ctx,
    cart.items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
  );
  const json = pricedOrderToJson(order);
  return {
    ...json,
    itemCount: cart.items.length,
    unitCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    gstRatePercent: business.gstRateBp / 100,
  };
}

export function getCart(user) {
  return withOrg(user.organizationId, (tx) => pricedCart(tx, user));
}

/** Sets the quantity of one SKU (adds the line if it is new). */
export function setQuantity(user, sku, quantity) {
  return withOrg(user.organizationId, async (tx) => {
    await assertActiveItem(tx, sku);
    const cart = await cartFor(tx, user);
    await tx.cartItem.upsert({
      where: { cartId_sku: { cartId: cart.id, sku } },
      update: { quantity },
      create: { cartId: cart.id, organizationId: user.organizationId, sku, quantity },
    });
    return pricedCart(tx, user);
  });
}

/** Adds units to a SKU already in the cart, or adds the line. */
export function addItem(user, sku, quantity) {
  return withOrg(user.organizationId, async (tx) => {
    await assertActiveItem(tx, sku);
    const cart = await cartFor(tx, user);
    const existing = cart.items.find((i) => i.sku === sku);
    const next = (existing?.quantity ?? 0) + quantity;
    if (next > business.maxLineQuantity) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `You can have at most ${business.maxLineQuantity} of one item in the cart; you already have ${existing.quantity}.`,
        400,
      );
    }
    await tx.cartItem.upsert({
      where: { cartId_sku: { cartId: cart.id, sku } },
      update: { quantity: next },
      create: { cartId: cart.id, organizationId: user.organizationId, sku, quantity },
    });
    return pricedCart(tx, user);
  });
}

export function removeItem(user, sku) {
  return withOrg(user.organizationId, async (tx) => {
    const cart = await cartFor(tx, user);
    await tx.cartItem.deleteMany({ where: { cartId: cart.id, sku } });
    return pricedCart(tx, user);
  });
}

export function clearCart(user) {
  return withOrg(user.organizationId, async (tx) => {
    const cart = await cartFor(tx, user);
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    return pricedCart(tx, user);
  });
}
