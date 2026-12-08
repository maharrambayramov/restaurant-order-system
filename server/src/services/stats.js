/**
 * Dashboard numbers for "today" (UTC day, so results are the same on every machine).
 * Cancelled orders are not counted as revenue.
 */
export function getStats(db) {
  const today = "date(created_at) = date('now')";

  const totals = db
    .prepare(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_cents END), 0) AS revenue_cents,
              COALESCE(ROUND(AVG(CASE WHEN status != 'cancelled' THEN total_cents END)), 0) AS average_cents
       FROM orders WHERE ${today}`,
    )
    .get();

  const byStatus = Object.fromEntries(
    db
      .prepare(`SELECT status, COUNT(*) AS n FROM orders WHERE ${today} GROUP BY status`)
      .all()
      .map((row) => [row.status, row.n]),
  );

  const topItems = db
    .prepare(
      `SELECT oi.name, oi.emoji, SUM(oi.quantity) AS quantity, SUM(oi.quantity * oi.unit_price_cents) AS revenue_cents
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE date(o.created_at) = date('now') AND o.status != 'cancelled'
       GROUP BY oi.name, oi.emoji ORDER BY quantity DESC, revenue_cents DESC LIMIT 5`,
    )
    .all()
    .map((row) => ({ name: row.name, emoji: row.emoji, quantity: row.quantity, revenueCents: row.revenue_cents }));

  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  db.prepare(
    `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour, COUNT(*) AS n
     FROM orders WHERE ${today} GROUP BY hour`,
  )
    .all()
    .forEach((row) => { hourly[row.hour].orders = row.n; });

  const recent = db
    .prepare(
      `SELECT id, code, customer_name, table_number, status, total_cents, created_at
       FROM orders ORDER BY id DESC LIMIT 10`,
    )
    .all()
    .map((row) => ({
      id: row.id, code: row.code, customerName: row.customer_name, tableNumber: row.table_number,
      status: row.status, totalCents: row.total_cents, createdAt: row.created_at,
    }));

  return {
    orders: totals.orders,
    revenueCents: totals.revenue_cents,
    averageCents: totals.average_cents,
    byStatus,
    topItems,
    hourly,
    recent,
  };
}
