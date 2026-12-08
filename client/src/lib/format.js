export const formatPrice = (cents) => `${(cents / 100).toFixed(2)} ₼`;

export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function minutesSince(iso, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}

export const STATUS_LABELS = {
  pending: 'Received',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  cancelled: 'Cancelled',
};

export const STATUS_FLOW = ['pending', 'preparing', 'ready', 'served'];
