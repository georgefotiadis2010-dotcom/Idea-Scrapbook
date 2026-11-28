const PIN_ENABLED_KEY = 'scrapbook_pin_enabled';
const PIN_HASH_KEY = 'scrapbook_pin_hash';
const PIN_SALT_PREFIX = 'scrapbook-v1:';
const PIN_REGEX = /^\d{4}$/;

function getStorage(): Storage | null {
  try {
    const candidate =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof localStorage !== 'undefined'
          ? localStorage
          : null;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Computes a deterministic SHA-256 hex digest for a PIN using a versioned prefix.
 */
export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(PIN_SALT_PREFIX + pin);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Returns true only when PIN lock is explicitly enabled AND a PIN hash exists.
 */
export function isPinEnabled(): boolean {
  const storage = getStorage();
  if (!storage) return false;

  try {
    const enabled = storage.getItem(PIN_ENABLED_KEY) === 'true';
    const hash = storage.getItem(PIN_HASH_KEY);
    return enabled && Boolean(hash && hash.length > 0);
  } catch {
    return false;
  }
}

/**
 * Validates a 4-digit PIN, hashes it with SHA-256, stores it, and enables PIN lock.
 */
export async function setPinCode(pin: string): Promise<void> {
  if (!PIN_REGEX.test(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const storage = getStorage();
  if (!storage) {
    throw new Error('Local storage is unavailable.');
  }

  const hash = await hashPin(pin);
  storage.setItem(PIN_HASH_KEY, hash);
  storage.setItem(PIN_ENABLED_KEY, 'true');
}

/**
 * Verifies a 4-digit candidate PIN against the stored SHA-256 hash.
 */
export async function verifyPinCode(pin: string): Promise<boolean> {
  if (!PIN_REGEX.test(pin)) {
    return false;
  }
  const storage = getStorage();
  if (!storage) return false;

  try {
    const storedHash = storage.getItem(PIN_HASH_KEY);
    if (!storedHash) return false;

    const candidateHash = await hashPin(pin);
    return candidateHash === storedHash;
  } catch {
    return false;
  }
}

/**
 * Disables the PIN lock and clears the stored PIN hash.
 */
export function disablePinCode(): void {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.setItem(PIN_ENABLED_KEY, 'false');
    storage.removeItem(PIN_HASH_KEY);
  } catch {
    // Ignore storage access errors when disabling
  }
}
