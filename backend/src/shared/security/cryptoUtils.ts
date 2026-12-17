import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';

const encryptionKey = Buffer.from(env.fieldEncryptionKey, 'base64');
const blindIndexKey = Buffer.from(env.blindIndexKey, 'base64');
const encryptionVersion = 'v1';

/** Alfabeto sem caracteres ambíguos (0/O, 1/I). 32 símbolos = sem viés no módulo. */
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

export const hmacSha256Hex = (key: string | Buffer, value: string): string =>
  createHmac('sha256', key).update(value).digest('hex');

export function safeCompare(first: string, second: string): boolean {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return firstBuffer.length === secondBuffer.length && timingSafeEqual(firstBuffer, secondBuffer);
}

export const generateRandomToken = (byteLength = 32): string => randomBytes(byteLength).toString('base64url');

export function generateReadableCode(length: number): string {
  let code = '';
  for (const byte of randomBytes(length)) code += codeAlphabet[byte % codeAlphabet.length];
  return code;
}

/** AES-256-GCM: confidencialidade + integridade. Formato: v1:iv:authTag:cipherText */
export function encryptField(plainText: string): string {
  const initializationVector = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, initializationVector);
  const cipherText = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  return [encryptionVersion, initializationVector, cipher.getAuthTag(), cipherText]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64')))
    .join(':');
}

export function decryptField(payload: string): string {
  const [version, initializationVector, authTag, cipherText] = payload.split(':');
  if (version !== encryptionVersion || !initializationVector || !authTag || !cipherText) {
    throw new Error('Conteúdo criptografado inválido.');
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(initializationVector, 'base64'));
  decipher.setAuthTag(Buffer.from(authTag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(cipherText, 'base64')), decipher.final()]).toString('utf8');
}

/** Índice cego: permite buscar por CPF/CNPJ sem guardar o número aberto. */
export const blindIndex = (normalizedValue: string): string => hmacSha256Hex(blindIndexKey, normalizedValue);

export const onlyDigits = (value: string): string => value.replace(/\D/g, '');

export const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
