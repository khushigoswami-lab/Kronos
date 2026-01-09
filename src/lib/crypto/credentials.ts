import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

interface EncryptedData {
  ciphertext: string; // Base64 encoded
  iv: string; // Base64 encoded
}

function getEncryptionKey(): Buffer {
  const key = process.env.BNI_ENCRYPTION_KEY;
  if (!key) {
    throw new Error("BNI_ENCRYPTION_KEY environment variable is not set");
  }
  if (key.length !== 64) {
    throw new Error(
      "BNI_ENCRYPTION_KEY must be 64 hex characters (32 bytes). " +
        `Current length: ${key.length}. ` +
        "Generate with: openssl rand -hex 32"
    );
  }
  // Validate hex format
  if (!/^[0-9a-fA-F]+$/.test(key)) {
    throw new Error("BNI_ENCRYPTION_KEY must contain only hexadecimal characters");
  }
  return Buffer.from(key, "hex");
}

export function encryptCredential(plaintext: string): EncryptedData {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8");
  encrypted = Buffer.concat([encrypted, cipher.final()]);

  // Append auth tag to ciphertext
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    ciphertext: combined.toString("base64"),
    iv: iv.toString("base64"),
  };
}

export function decryptCredential(encrypted: EncryptedData): string {
  const key = getEncryptionKey();
  const iv = Buffer.from(encrypted.iv, "base64");
  const combined = Buffer.from(encrypted.ciphertext, "base64");

  // Extract auth tag from end
  const authTag = combined.subarray(-AUTH_TAG_LENGTH);
  const ciphertext = combined.subarray(0, -AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext);
  decrypted = Buffer.concat([decrypted, decipher.final()]);

  return decrypted.toString("utf8");
}

export interface CredentialPair {
  username: string;
  password: string;
}

export interface EncryptedCredentials {
  encryptedUsername: string;
  encryptedPassword: string;
  iv: string;
}

export function encryptCredentials(credentials: CredentialPair): EncryptedCredentials {
  // Use the same IV for both username and password for simplicity
  // Each field is still encrypted separately with the same IV but different ciphertexts
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const encryptField = (plaintext: string): string => {
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(plaintext, "utf8");
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([encrypted, authTag]).toString("base64");
  };

  return {
    encryptedUsername: encryptField(credentials.username),
    encryptedPassword: encryptField(credentials.password),
    iv: iv.toString("base64"),
  };
}

export function decryptCredentials(encrypted: EncryptedCredentials): CredentialPair {
  const key = getEncryptionKey();
  const iv = Buffer.from(encrypted.iv, "base64");

  const decryptField = (ciphertext: string): string => {
    const combined = Buffer.from(ciphertext, "base64");
    const authTag = combined.subarray(-AUTH_TAG_LENGTH);
    const encryptedData = combined.subarray(0, -AUTH_TAG_LENGTH);

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedData);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString("utf8");
  };

  return {
    username: decryptField(encrypted.encryptedUsername),
    password: decryptField(encrypted.encryptedPassword),
  };
}
