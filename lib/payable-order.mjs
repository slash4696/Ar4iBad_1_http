// Shared by the Mini App and the operator's Stars readiness check.
export const payableOrderSql = `SELECT id FROM telegram_orders WHERE id=$1 AND telegram_id=$2 AND status='awaiting_payment' AND price_stars=$3`;
