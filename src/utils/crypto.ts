import crypto from "crypto";

function getKey(): Buffer | null {
  const hex = process.env.SECRET_KEY_HEX;
  if (!hex) return null;
  try { return Buffer.from(hex, "hex"); } catch { return null; }
}

export function encryptMaybe(plain?: string | null): string | null | undefined {
  if (plain == null) return plain;
  const key = getKey();
  if (!key) return plain; // если ключ не задан — не шифруем

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // <iv>:<tag>:<ciphertext> в base64
  return `${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

export function decryptMaybe(enc?: string | null): string | null | undefined {
  if (enc == null) return enc;
  const key = getKey();
  if (!key) return enc; // нет ключа — возвращаем как есть (для обратной совместимости)

  const parts = String(enc).split(":");
  if (parts.length !== 3) return enc;
  const [ivB64, tagB64, ctB64] = parts;
  try {
    const iv = Buffer.from(ivB64, "base64");
    const tag = Buffer.from(tagB64, "base64");
    const ct = Buffer.from(ctB64, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
    return pt;
  } catch {
    return enc; // если что-то пошло не так — отдаём как есть
  }
}
