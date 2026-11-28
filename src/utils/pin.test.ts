// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  disablePinCode,
  hashPin,
  isPinEnabled,
  setPinCode,
  verifyPinCode,
} from './pin';

describe('pin utilities', () => {
  beforeEach(() => {
    if (typeof window.localStorage?.clear !== 'function') {
      const store = new Map<string, string>();
      const memoryStorage: Storage = {
        get length() {
          return store.size;
        },
        clear: () => store.clear(),
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        removeItem: (key: string) => {
          store.delete(key);
        },
        setItem: (key: string, value: string) => {
          store.set(key, String(value));
        },
      };
      Object.defineProperty(window, 'localStorage', {
        value: memoryStorage,
        configurable: true,
      });
      Object.defineProperty(globalThis, 'localStorage', {
        value: memoryStorage,
        configurable: true,
      });
    }
    window.localStorage.clear();
  });

  it('produces deterministic SHA-256 hex digests via hashPin', async () => {
    const hashA = await hashPin('1234');
    const hashB = await hashPin('1234');
    const hashOther = await hashPin('4321');

    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA).not.toBe(hashOther);
  });

  it('defaults isPinEnabled to false unless enabled AND hash exists', async () => {
    expect(isPinEnabled()).toBe(false);

    localStorage.setItem('scrapbook_pin_enabled', 'true');
    expect(isPinEnabled()).toBe(false);

    localStorage.setItem('scrapbook_pin_enabled', 'false');
    localStorage.setItem('scrapbook_pin_hash', await hashPin('1234'));
    expect(isPinEnabled()).toBe(false);
  });

  it('validates 4-digit PINs in setPinCode and verifies them accurately', async () => {
    await expect(setPinCode('123')).rejects.toThrow();
    await expect(setPinCode('12345')).rejects.toThrow();
    await expect(setPinCode('12ab')).rejects.toThrow();
    await expect(setPinCode('')).rejects.toThrow();
    expect(isPinEnabled()).toBe(false);

    await setPinCode('0420');
    expect(isPinEnabled()).toBe(true);
    expect(localStorage.getItem('scrapbook_pin_enabled')).toBe('true');
    expect(localStorage.getItem('scrapbook_pin_hash')).toMatch(/^[a-f0-9]{64}$/);

    await expect(verifyPinCode('0420')).resolves.toBe(true);
    await expect(verifyPinCode('0421')).resolves.toBe(false);
    await expect(verifyPinCode('420')).resolves.toBe(false);
    await expect(verifyPinCode('abcd')).resolves.toBe(false);
  });

  it('disables PIN lock and clears stored hash via disablePinCode', async () => {
    await setPinCode('9876');
    expect(isPinEnabled()).toBe(true);

    disablePinCode();
    expect(isPinEnabled()).toBe(false);
    expect(localStorage.getItem('scrapbook_pin_enabled')).toBe('false');
    expect(localStorage.getItem('scrapbook_pin_hash')).toBeNull();
    await expect(verifyPinCode('9876')).resolves.toBe(false);
  });
});
