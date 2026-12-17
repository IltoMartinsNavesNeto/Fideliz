import { ObjectId } from 'mongodb';
import { env } from '../../config/env.js';
import { collections, type UserDocument } from '../../infra/database/collections.js';
import { runInTransaction } from '../../infra/database/mongoClient.js';
import { AppError, conflict, unauthorized } from '../../shared/errors/appError.js';
import {
  blindIndex,
  encryptField,
  generateRandomToken,
  generateReadableCode,
  sha256Hex,
} from '../../shared/security/cryptoUtils.js';
import { hashPassword, simulatePasswordCheck, verifyPassword } from '../../shared/security/passwordHasher.js';
import { signAccessToken } from '../../shared/security/tokenService.js';
import { recordAudit } from '../audit/auditLogger.js';
import type { LoginInput, RegisterBusinessInput, RegisterCustomerInput } from './authSchemas.js';

const maxFailedLogins = 5;
const lockDurationMinutes = 15;
/** Duas abas renovando ao mesmo tempo não são ataque: damos uma pequena tolerância. */
const refreshReuseGraceMilliseconds = 15_000;

export interface SessionMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface PublicUserProfile {
  userId: string;
  name: string;
  email: string;
  accountType: UserDocument['accountType'];
  customerCode?: string;
  marketingOptIn: boolean;
  companyId?: string;
  companyName?: string;
  businessRole?: UserDocument['businessRole'];
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUserProfile;
}

const invalidCredentials = () => new AppError(401, 'invalidCredentials', 'E-mail ou senha incorretos.');
const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

export function toSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

export async function buildPublicProfile(user: UserDocument): Promise<PublicUserProfile> {
  const company = user.companyId
    ? await collections.companies().findOne({ _id: user.companyId }, { projection: { name: 1 } })
    : null;
  return {
    userId: user._id.toHexString(),
    name: user.name,
    email: user.email,
    accountType: user.accountType,
    customerCode: user.customerCode,
    marketingOptIn: user.marketingOptIn,
    companyId: user.companyId?.toHexString(),
    companyName: company?.name,
    businessRole: user.businessRole,
  };
}

async function issueSession(
  user: UserDocument,
  metadata: SessionMetadata,
  familyId = new ObjectId(),
  sessionId = new ObjectId(),
): Promise<AuthResult> {
  const refreshToken = generateRandomToken(48);
  const now = new Date();
  await collections.refreshSessions().insertOne({
    _id: sessionId,
    userId: user._id,
    familyId,
    tokenHash: sha256Hex(refreshToken),
    expiresAt: addDays(now, env.refreshTokenTtlDays),
    userAgent: metadata.userAgent?.slice(0, 200),
    createdAt: now,
  });
  const accessToken = await signAccessToken({
    userId: user._id.toHexString(),
    accountType: user.accountType,
    companyId: user.companyId?.toHexString(),
    businessRole: user.businessRole,
  });
  return { accessToken, refreshToken, user: await buildPublicProfile(user) };
}

async function generateUniqueCustomerCode(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const customerCode = `FDZ${generateReadableCode(6)}`;
    const alreadyUsed = await collections.users().findOne({ customerCode }, { projection: { _id: 1 } });
    if (!alreadyUsed) return customerCode;
  }
  throw new Error('Não foi possível gerar um código de cliente único.');
}

async function assertEmailAvailable(email: string, accountType: UserDocument['accountType']): Promise<void> {
  const existingUser = await collections.users().findOne({ email, accountType }, { projection: { _id: 1 } });
  if (existingUser) throw conflict('emailInUse', 'Já existe uma conta com esse e-mail. Tente entrar.');
}

export async function registerCustomer(input: RegisterCustomerInput, metadata: SessionMetadata): Promise<AuthResult> {
  await assertEmailAvailable(input.email, 'customer');

  const documentHash = input.document ? blindIndex(input.document) : undefined;
  if (documentHash) {
    const documentInUse = await collections.users().findOne({ documentHash, accountType: 'customer' }, { projection: { _id: 1 } });
    if (documentInUse) throw conflict('documentInUse', 'Esse CPF já está cadastrado. Tente entrar.');
  }

  const now = new Date();
  const customer: UserDocument = {
    _id: new ObjectId(),
    accountType: 'customer',
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    customerCode: await generateUniqueCustomerCode(),
    marketingOptIn: input.marketingOptIn,
    failedLoginCount: 0,
    createdAt: now,
    updatedAt: now,
    ...(input.document && documentHash ? { documentHash, documentEncrypted: encryptField(input.document) } : {}),
    ...(input.phone ? { phoneEncrypted: encryptField(input.phone) } : {}),
    ...(input.birthDate ? { birthDateEncrypted: encryptField(input.birthDate), birthMonthDay: input.birthDate.slice(5) } : {}),
  };

  await collections.users().insertOne(customer);
  recordAudit({ actorType: 'user', actorId: customer._id, action: 'auth.customerRegistered', ipAddress: metadata.ipAddress });
  return issueSession(customer, metadata);
}

export async function registerBusiness(input: RegisterBusinessInput, metadata: SessionMetadata): Promise<AuthResult> {
  const companyDocumentHash = blindIndex(input.companyDocument);
  const companyExists = await collections.companies().findOne({ documentHash: companyDocumentHash }, { projection: { _id: 1 } });
  if (companyExists) throw conflict('companyExists', 'Essa empresa (CNPJ) já está cadastrada.');
  await assertEmailAvailable(input.email, 'business');

  const now = new Date();
  const companyId = new ObjectId();
  const owner: UserDocument = {
    _id: new ObjectId(),
    accountType: 'business',
    name: input.ownerName,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    companyId,
    businessRole: 'owner',
    marketingOptIn: false,
    failedLoginCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  await runInTransaction(async (session) => {
    await collections.companies().insertOne(
      {
        _id: companyId,
        name: input.companyName,
        slug: `${toSlug(input.companyName)}-${generateReadableCode(4).toLowerCase()}`,
        documentHash: companyDocumentHash,
        documentEncrypted: encryptField(input.companyDocument),
        category: input.category,
        city: input.city,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      { session },
    );
    await collections.users().insertOne(owner, { session });
  });

  recordAudit({ companyId, actorType: 'user', actorId: owner._id, action: 'auth.businessRegistered', ipAddress: metadata.ipAddress });
  return issueSession(owner, metadata);
}

async function registerFailedLogin(user: UserDocument, metadata: SessionMetadata): Promise<void> {
  const reachedLimit = user.failedLoginCount + 1 >= maxFailedLogins;
  await collections.users().updateOne(
    { _id: user._id },
    reachedLimit
      ? { $set: { failedLoginCount: 0, lockedUntil: addMinutes(new Date(), lockDurationMinutes) } }
      : { $inc: { failedLoginCount: 1 } },
  );
  if (reachedLimit) {
    recordAudit({ companyId: user.companyId, actorType: 'user', actorId: user._id, action: 'auth.accountLocked', ipAddress: metadata.ipAddress });
  }
}

export async function login(input: LoginInput, metadata: SessionMetadata): Promise<AuthResult> {
  const user = await collections.users().findOne({
    email: input.email,
    accountType: input.accountType,
    deletedAt: { $exists: false },
  });
  if (!user) {
    await simulatePasswordCheck(input.password);
    throw invalidCredentials();
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(429, 'accountLocked', `Muitas tentativas erradas. Tente de novo em ${lockDurationMinutes} minutos.`);
  }

  const passwordMatches = await verifyPassword(user.passwordHash, input.password);
  if (!passwordMatches) {
    await registerFailedLogin(user, metadata);
    throw invalidCredentials();
  }

  if (user.companyId) {
    const company = await collections.companies().findOne({ _id: user.companyId }, { projection: { status: 1 } });
    if (company?.status !== 'active') throw new AppError(403, 'companySuspended', 'O acesso desta empresa está suspenso.');
  }

  await collections.users().updateOne({ _id: user._id }, { $set: { failedLoginCount: 0 }, $unset: { lockedUntil: '' } });
  return issueSession(user, metadata);
}

async function revokeSessionFamily(familyId: ObjectId): Promise<void> {
  await collections.refreshSessions().updateMany(
    { familyId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );
}

/** Rotação de refresh token com detecção de reuso (token roubado derruba todas as sessões da família). */
export async function refreshSession(refreshToken: string, metadata: SessionMetadata): Promise<AuthResult> {
  const now = new Date();
  const currentSession = await collections.refreshSessions().findOne({ tokenHash: sha256Hex(refreshToken) });
  if (!currentSession || currentSession.expiresAt <= now) throw unauthorized();

  if (currentSession.revokedAt) {
    const rotatedMoments = now.getTime() - currentSession.revokedAt.getTime();
    if (currentSession.replacedBy && rotatedMoments < refreshReuseGraceMilliseconds) {
      throw new AppError(401, 'sessionRotated', 'Sessão renovada em outra aba.');
    }
    await revokeSessionFamily(currentSession.familyId);
    recordAudit({ actorType: 'user', actorId: currentSession.userId, action: 'auth.refreshReuseDetected', ipAddress: metadata.ipAddress });
    throw unauthorized();
  }

  const user = await collections.users().findOne({ _id: currentSession.userId, deletedAt: { $exists: false } });
  if (!user) throw unauthorized();

  const replacementSessionId = new ObjectId();
  const claimedSession = await collections.refreshSessions().findOneAndUpdate(
    { _id: currentSession._id, revokedAt: { $exists: false } },
    { $set: { revokedAt: now, replacedBy: replacementSessionId } },
  );
  if (!claimedSession) throw new AppError(401, 'sessionRotated', 'Sessão renovada em outra aba.');

  return issueSession(user, metadata, currentSession.familyId, replacementSessionId);
}

export async function logout(refreshToken: string): Promise<void> {
  await collections.refreshSessions().updateOne(
    { tokenHash: sha256Hex(refreshToken), revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );
}

export async function revokeAllSessions(userId: ObjectId): Promise<void> {
  await collections.refreshSessions().updateMany({ userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
}

export async function getProfile(userId: ObjectId): Promise<PublicUserProfile> {
  const user = await collections.users().findOne({ _id: userId, deletedAt: { $exists: false } });
  if (!user) throw unauthorized();
  return buildPublicProfile(user);
}
