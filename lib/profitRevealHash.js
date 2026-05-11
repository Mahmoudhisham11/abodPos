/**
 * تجزئة كلمة مرور إظهار الربح مع ربطها بالفرع (لا تُخزَّن كلمات المرور كنص).
 */

function utf8Bytes(str) {
  return new TextEncoder().encode(str);
}

/** SHA-256 كنص hex لسلسلة UTF-8 */
export async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', utf8Bytes(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * @param {string} password
 * @param {string} shop — اسم الفرع كما في localStorage
 */
export async function hashProfitRevealPassword(password, shop) {
  const shopTrimmed = String(shop ?? '').trim();
  const payload = `${password}|${shopTrimmed}`;
  return sha256Hex(payload);
}

/**
 * @param {string} password
 * @param {string} shop
 * @param {string} storedHex — القيمة المحفوظة في Firestore
 */
export async function verifyProfitRevealPassword(password, shop, storedHex) {
  if (!storedHex || typeof storedHex !== 'string') return false;
  const hex = await hashProfitRevealPassword(password, shop);
  return hex === storedHex.toLowerCase();
}
