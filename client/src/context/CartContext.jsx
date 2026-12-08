import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'cart';

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  // Each line: { id, name, emoji, priceCents, quantity }
  const [lines, setLines] = useState(loadCart);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines]);

  const value = useMemo(() => {
    const setQuantity = (id, quantity) =>
      setLines((current) =>
        quantity <= 0
          ? current.filter((line) => line.id !== id)
          : current.map((line) => (line.id === id ? { ...line, quantity: Math.min(quantity, 20) } : line)),
      );

    return {
      lines,
      count: lines.reduce((sum, line) => sum + line.quantity, 0),
      totalCents: lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0),
      quantityOf: (id) => lines.find((line) => line.id === id)?.quantity ?? 0,
      add: (item) =>
        setLines((current) => {
          const existing = current.find((line) => line.id === item.id);
          if (existing) {
            return current.map((line) =>
              line.id === item.id ? { ...line, quantity: Math.min(line.quantity + 1, 20) } : line,
            );
          }
          const { id, name, emoji, priceCents } = item;
          return [...current, { id, name, emoji, priceCents, quantity: 1 }];
        }),
      setQuantity,
      // Keep cart prices in sync with the live menu and drop items that were removed.
      syncWithMenu: (items) =>
        setLines((current) => {
          const byId = new Map(items.map((item) => [item.id, item]));
          const next = current
            .filter((line) => byId.has(line.id))
            .map((line) => ({ ...line, priceCents: byId.get(line.id).priceCents, name: byId.get(line.id).name }));
          const changed = next.length !== current.length
            || next.some((line, i) => line.priceCents !== current[i].priceCents || line.name !== current[i].name);
          return changed ? next : current;
        }),
      clear: () => setLines([]),
    };
  }, [lines]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext);
}
