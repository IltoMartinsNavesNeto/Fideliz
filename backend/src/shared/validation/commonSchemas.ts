import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { onlyDigits } from '../security/cryptoUtils.js';

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Identificador inválido.')
  .transform((value) => new ObjectId(value));

export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido.').max(254);

export const passwordSchema = z
  .string()
  .min(10, 'A senha precisa ter pelo menos 10 caracteres.')
  .max(128)
  .regex(/[A-Za-z]/, 'A senha precisa ter letras.')
  .regex(/\d/, 'A senha precisa ter números.');

export const personNameSchema = z.string().trim().min(2, 'Informe seu nome.').max(80);

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Data inválida.');

export const moneyCentsSchema = z.number().int().min(0).max(100_000_000);

function hasValidCheckDigits(digits: string, weightsList: number[][]): boolean {
  return weightsList.every((weights) => {
    const sum = weights.reduce((total, weight, position) => total + Number(digits[position]) * weight, 0);
    const remainder = sum % 11;
    const expectedDigit = remainder < 2 ? 0 : 11 - remainder;
    return Number(digits[weights.length]) === expectedDigit;
  });
}

export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  return hasValidCheckDigits(digits, [
    [10, 9, 8, 7, 6, 5, 4, 3, 2],
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);
}

export function isValidCnpj(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  return hasValidCheckDigits(digits, [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]);
}

export const cpfSchema = z.string().refine(isValidCpf, 'CPF inválido.').transform(onlyDigits);
export const cnpjSchema = z.string().refine(isValidCnpj, 'CNPJ inválido.').transform(onlyDigits);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
