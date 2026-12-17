/**
 * Dados de DEMONSTRAÇÃO para desenvolvimento local. Nunca rode em produção.
 * Logins criados (apenas para testes locais):
 *   Empresa: dono@cafedemo.test   / Demo12345fdz   (Café Demo)
 *   Cliente: cliente@demo.test    / Demo12345fdz
 */
import { ObjectId } from 'mongodb';
import { isProduction } from '../src/config/env.js';
import { collections } from '../src/infra/database/collections.js';
import { ensureDatabaseStructure } from '../src/infra/database/indexes.js';
import { connectDatabase, disconnectDatabase } from '../src/infra/database/mongoClient.js';
import { registerBusiness, registerCustomer } from '../src/modules/auth/authService.js';
import { createCampaign } from '../src/modules/campaigns/campaignService.js';
import { createProgram } from '../src/modules/programs/programService.js';

const demoPassword = 'Demo12345fdz';
const demoBusinessEmail = 'dono@cafedemo.test';
const demoCustomerEmail = 'cliente@demo.test';

async function seedDemo(): Promise<void> {
  if (isProduction) throw new Error('O seed de demonstração não roda em produção.');
  await connectDatabase();
  await ensureDatabaseStructure();

  const existing = await collections.users().findOne({ email: demoBusinessEmail, accountType: 'business' });
  if (existing) {
    console.log('Dados de demonstração já existem. Nada a fazer.');
    return;
  }

  const business = await registerBusiness(
    {
      companyName: 'Café Demo',
      companyDocument: '11222333000181',
      category: 'Cafeteria',
      city: 'Goiânia',
      ownerName: 'Dona do Café',
      email: demoBusinessEmail,
      password: demoPassword,
      acceptedTerms: true,
    },
    {},
  );
  const context = {
    userId: new ObjectId(business.user.userId),
    companyId: new ObjectId(business.user.companyId),
    businessRole: 'owner' as const,
  };

  const program = await createProgram(context, {
    name: 'Cartão Café',
    description: 'A cada compra acima de R$ 10 você ganha 1 selo.',
    ruleType: 'perPurchase',
    stampsRequired: 10,
    minPurchaseAmountCents: 1000,
    eligibleSkus: [],
    maxStampsPerPurchase: 5,
    stampsExpireInDays: 180,
    status: 'active',
    rewards: [
      { title: '10% de desconto', stampsCost: 5, rewardType: 'discountPercent', rewardValue: 10 },
      { title: 'Café grátis', stampsCost: 10, rewardType: 'freeProduct' },
    ],
  });

  const now = new Date();
  await createCampaign(context, {
    campaignType: 'welcome',
    title: 'Boas-vindas! ☕',
    message: 'Você ganhou 1 selo só por entrar no Cartão Café.',
    bonusStamps: 1,
    stampMultiplier: 1,
    startsAt: now,
    status: 'active',
  });
  await createCampaign(context, {
    campaignType: 'birthday',
    title: 'Feliz aniversário! 🎂',
    message: 'Presente da casa: 2 selos no seu cartão.',
    bonusStamps: 2,
    stampMultiplier: 1,
    startsAt: now,
    status: 'active',
  });

  const customer = await registerCustomer(
    {
      name: 'Cliente Demo',
      email: demoCustomerEmail,
      password: demoPassword,
      birthDate: '1995-06-15',
      marketingOptIn: true,
      acceptedTerms: true,
    },
    {},
  );

  console.log('Seed concluído:');
  console.log(`  Programa: ${program.name} (${program.programId})`);
  console.log(`  Empresa:  ${demoBusinessEmail}`);
  console.log(`  Cliente:  ${demoCustomerEmail} · código ${customer.user.customerCode}`);
  console.log('  Senha das duas contas: veja o topo de scripts/seedDemo.ts');
}

seedDemo()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void disconnectDatabase());
