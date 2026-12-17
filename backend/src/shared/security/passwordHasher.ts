import argon2 from 'argon2';

// Parâmetros recomendados pela OWASP para argon2id.
const hashOptions = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

let dummyHashPromise: Promise<string> | undefined;

export const hashPassword = (plainPassword: string): Promise<string> => argon2.hash(plainPassword, hashOptions);

export async function verifyPassword(passwordHash: string, plainPassword: string): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

/** Gasta o mesmo tempo de um login real quando o e-mail não existe (evita descobrir contas pelo tempo). */
export async function simulatePasswordCheck(plainPassword: string): Promise<false> {
  dummyHashPromise ??= hashPassword('fideliz-timing-protection');
  await verifyPassword(await dummyHashPromise, plainPassword);
  return false;
}
