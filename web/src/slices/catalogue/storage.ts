/* Small things this browser remembers. Without storage nothing is remembered, and nothing breaks. */
export const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export const store = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* See above */ } };
