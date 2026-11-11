import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

function createMemoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.has(String(key)) ? values.get(String(key)) : null,
    setItem: (key, value) => values.set(String(key), String(value)),
    removeItem: (key) => values.delete(String(key)),
    clear: () => values.clear(),
  };
}

const localStore = createMemoryStorage();
const sessionStore = createMemoryStorage();
Object.defineProperty(window, 'localStorage', { configurable: true, value: localStore });
Object.defineProperty(window, 'sessionStorage', { configurable: true, value: sessionStore });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStore });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: sessionStore });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});
