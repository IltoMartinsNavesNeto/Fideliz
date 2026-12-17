import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banner, EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { FormField, SelectField } from '../../components/FormField';
import { StampGrid } from '../../components/LoyaltyVisuals';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { Program, Reward, RewardType, RuleType } from '../../types/api';
import { formatMoney, parseMoneyToCents, rewardTypeLabels, ruleTypeLabels } from '../../utils/formatters';

interface RewardForm {
  rewardId?: string;
  title: string;
  stampsCost: string;
  rewardType: RewardType;
  rewardValue: string;
}

interface ProgramForm {
  programId?: string;
  name: string;
  description: string;
  ruleType: RuleType;
  stampsRequired: string;
  minPurchaseAmount: string;
  amountPerStamp: string;
  eligibleSkus: string;
  maxStampsPerPurchase: string;
  stampsExpireInDays: string;
  status: Program['status'];
  rewards: RewardForm[];
}

const emptyReward: RewardForm = { title: '', stampsCost: '10', rewardType: 'freeProduct', rewardValue: '' };

const rewardTemplates: { templateName: string; description: string; form: Omit<ProgramForm, 'status'> }[] = [
  {
    templateName: '☕ Clássico: 10 compras = 1 grátis',
    description: 'Ideal para cafeteria, padaria, açaí, barbearia.',
    form: {
      name: 'Cartão Fidelidade',
      description: 'A cada compra você ganha 1 selo.',
      ruleType: 'perPurchase',
      stampsRequired: '10',
      minPurchaseAmount: '10,00',
      amountPerStamp: '',
      eligibleSkus: '',
      maxStampsPerPurchase: '1',
      stampsExpireInDays: '180',
      rewards: [
        { title: '10% de desconto', stampsCost: '5', rewardType: 'discountPercent', rewardValue: '10' },
        { title: 'Produto grátis', stampsCost: '10', rewardType: 'freeProduct', rewardValue: '' },
      ],
    },
  },
  {
    templateName: '💰 Gastou, ganhou',
    description: 'Selo a cada R$ 20 — bom para ticket variável (restaurante, mercado).',
    form: {
      name: 'Clube de Pontos',
      description: 'A cada R$ 20 em compras você ganha 1 selo.',
      ruleType: 'perAmount',
      stampsRequired: '10',
      minPurchaseAmount: '0',
      amountPerStamp: '20,00',
      eligibleSkus: '',
      maxStampsPerPurchase: '10',
      stampsExpireInDays: '365',
      rewards: [{ title: 'R$ 15 de desconto', stampsCost: '10', rewardType: 'discountAmount', rewardValue: '15,00' }],
    },
  },
  {
    templateName: '⭐ Produto campeão',
    description: 'Selo só nos produtos que você escolher (ex.: pizza, corte de cabelo).',
    form: {
      name: 'Fidelidade do Produto',
      description: 'Ganhe 1 selo por unidade dos produtos participantes.',
      ruleType: 'perProduct',
      stampsRequired: '8',
      minPurchaseAmount: '0',
      amountPerStamp: '',
      eligibleSkus: 'SKU-001',
      maxStampsPerPurchase: '5',
      stampsExpireInDays: '',
      rewards: [{ title: '1 unidade grátis', stampsCost: '8', rewardType: 'freeProduct', rewardValue: '' }],
    },
  },
];

const centsToInput = (cents?: number) => (cents ? (cents / 100).toFixed(2).replace('.', ',') : '');

function programToForm(program: Program): ProgramForm {
  return {
    programId: program.programId,
    name: program.name,
    description: program.description ?? '',
    ruleType: program.ruleType,
    stampsRequired: String(program.stampsRequired),
    minPurchaseAmount: centsToInput(program.minPurchaseAmountCents),
    amountPerStamp: centsToInput(program.amountPerStampCents),
    eligibleSkus: program.eligibleSkus.join(', '),
    maxStampsPerPurchase: String(program.maxStampsPerPurchase),
    stampsExpireInDays: program.stampsExpireInDays ? String(program.stampsExpireInDays) : '',
    status: program.status,
    rewards: program.rewards.map((reward) => ({
      rewardId: reward.rewardId,
      title: reward.title,
      stampsCost: String(reward.stampsCost),
      rewardType: reward.rewardType,
      rewardValue:
        reward.rewardType === 'discountAmount' ? centsToInput(reward.rewardValue) : reward.rewardValue ? String(reward.rewardValue) : '',
    })),
  };
}

function formToPayload(form: ProgramForm) {
  const rewards: Reward[] = form.rewards.map((reward) => {
    const rewardValue =
      reward.rewardType === 'discountAmount'
        ? parseMoneyToCents(reward.rewardValue)
        : reward.rewardType === 'discountPercent'
          ? Number(reward.rewardValue) || undefined
          : undefined;
    return {
      ...(reward.rewardId ? { rewardId: reward.rewardId } : {}),
      title: reward.title,
      stampsCost: Number(reward.stampsCost),
      rewardType: reward.rewardType,
      ...(rewardValue ? { rewardValue } : {}),
    };
  });
  const amountPerStampCents = parseMoneyToCents(form.amountPerStamp);
  return {
    name: form.name,
    ...(form.description ? { description: form.description } : {}),
    ruleType: form.ruleType,
    stampsRequired: Number(form.stampsRequired),
    minPurchaseAmountCents: parseMoneyToCents(form.minPurchaseAmount) ?? 0,
    ...(form.ruleType === 'perAmount' && amountPerStampCents ? { amountPerStampCents } : {}),
    eligibleSkus: form.ruleType === 'perProduct' ? form.eligibleSkus.split(',').map((sku) => sku.trim()).filter(Boolean) : [],
    maxStampsPerPurchase: Number(form.maxStampsPerPurchase) || 1,
    ...(form.stampsExpireInDays ? { stampsExpireInDays: Number(form.stampsExpireInDays) } : {}),
    status: form.status,
    rewards,
  };
}

export function ProgramsPage() {
  const [searchParams] = useSearchParams();
  const { data, errorMessage, isLoading, reload } = useApiData<{ programs: Program[] }>('/v1/company/programs');
  const [form, setForm] = useState<ProgramForm | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isFirstAccess = searchParams.get('primeiro') === '1';

  const updateForm = <K extends keyof ProgramForm>(field: K, value: ProgramForm[K]) =>
    setForm((current) => (current ? { ...current, [field]: value } : current));

  const updateReward = (index: number, changes: Partial<RewardForm>) =>
    setForm((current) =>
      current ? { ...current, rewards: current.rewards.map((reward, position) => (position === index ? { ...reward, ...changes } : reward)) } : current,
    );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setIsSaving(true);
    setMessage(null);
    try {
      const payload = formToPayload(form);
      if (form.programId) await apiRequest(`/v1/company/programs/${form.programId}`, { method: 'PUT', body: payload });
      else await apiRequest('/v1/company/programs', { method: 'POST', body: payload });
      setForm(null);
      setMessage({ tone: 'success', text: 'Programa salvo! Seus clientes já podem participar.' });
      await reload();
    } catch (error) {
      setMessage({ tone: 'error', text: getErrorMessage(error) });
    } finally {
      setIsSaving(false);
    }
  }

  if (form) {
    return (
      <div className="page">
        <PageHeader title={form.programId ? 'Editar programa' : 'Novo programa'} subtitle="Você decide as regras e os prêmios." />
        {message && <Banner tone={message.tone}>{message.text}</Banner>}
        <form className="stack" onSubmit={handleSubmit} noValidate>
          <section className="card">
            <h2 className="card__title">1. Como o cliente ganha selos</h2>
            <FormField label="Nome do programa" value={form.name} onChange={(event) => updateForm('name', event.target.value)} />
            <FormField label="Descrição para o cliente" value={form.description} onChange={(event) => updateForm('description', event.target.value)} />
            <SelectField
              label="Regra"
              value={form.ruleType}
              onChange={(value) => updateForm('ruleType', value as RuleType)}
              options={Object.entries(ruleTypeLabels).map(([value, label]) => ({ value, label }))}
            />
            {form.ruleType === 'perPurchase' && (
              <FormField label="Valor mínimo da compra (R$)" inputMode="decimal" hint="Deixe 0 para qualquer valor." value={form.minPurchaseAmount} onChange={(event) => updateForm('minPurchaseAmount', event.target.value)} />
            )}
            {form.ruleType === 'perAmount' && (
              <FormField label="1 selo a cada (R$)" inputMode="decimal" value={form.amountPerStamp} onChange={(event) => updateForm('amountPerStamp', event.target.value)} />
            )}
            {form.ruleType === 'perProduct' && (
              <FormField
                label="Códigos (SKU) dos produtos participantes"
                hint="Separe por vírgula. Use os mesmos códigos do seu sistema de vendas."
                value={form.eligibleSkus}
                onChange={(event) => updateForm('eligibleSkus', event.target.value)}
              />
            )}
            <div className="grid-2">
              <FormField label="Tamanho do cartão" type="number" min={1} max={30} inputMode="numeric" value={form.stampsRequired} onChange={(event) => updateForm('stampsRequired', event.target.value)} />
              <FormField label="Máx. selos por compra" type="number" min={1} max={50} inputMode="numeric" value={form.maxStampsPerPurchase} onChange={(event) => updateForm('maxStampsPerPurchase', event.target.value)} />
            </div>
            <FormField
              label="Selos expiram após (dias sem comprar)"
              type="number"
              inputMode="numeric"
              hint="Deixe vazio para nunca expirar."
              value={form.stampsExpireInDays}
              onChange={(event) => updateForm('stampsExpireInDays', event.target.value)}
            />
          </section>

          <section className="card">
            <h2 className="card__title">2. Recompensas</h2>
            {form.rewards.map((reward, index) => (
              <div key={index} className="stack" style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 'var(--space-3)' }}>
                <FormField label={`Prêmio ${index + 1}`} placeholder="Ex.: Café grátis" value={reward.title} onChange={(event) => updateReward(index, { title: event.target.value })} />
                <div className="grid-2">
                  <FormField label="Custa (selos)" type="number" inputMode="numeric" min={1} value={reward.stampsCost} onChange={(event) => updateReward(index, { stampsCost: event.target.value })} />
                  <SelectField
                    label="Tipo"
                    value={reward.rewardType}
                    onChange={(value) => updateReward(index, { rewardType: value as RewardType })}
                    options={Object.entries(rewardTypeLabels).map(([value, label]) => ({ value, label }))}
                  />
                </div>
                {(reward.rewardType === 'discountPercent' || reward.rewardType === 'discountAmount') && (
                  <FormField
                    label={reward.rewardType === 'discountPercent' ? 'Desconto (%)' : 'Desconto (R$)'}
                    inputMode="decimal"
                    value={reward.rewardValue}
                    onChange={(event) => updateReward(index, { rewardValue: event.target.value })}
                  />
                )}
                {form.rewards.length > 1 && (
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => updateForm('rewards', form.rewards.filter((_, position) => position !== index))}
                  >
                    Remover prêmio
                  </button>
                )}
              </div>
            ))}
            {form.rewards.length < 10 && (
              <button type="button" className="button button--secondary" onClick={() => updateForm('rewards', [...form.rewards, { ...emptyReward }])}>
                + Adicionar prêmio
              </button>
            )}
          </section>

          <section className="card">
            <h2 className="card__title">3. Prévia do cartão</h2>
            <StampGrid
              stampsBalance={0}
              stampsRequired={Math.min(Math.max(Number(form.stampsRequired) || 1, 1), 30)}
              rewardPositions={form.rewards.map((reward) => Number(reward.stampsCost))}
            />
            <SelectField
              label="Situação"
              value={form.status}
              onChange={(value) => updateForm('status', value as Program['status'])}
              options={[
                { value: 'active', label: 'Ativo (clientes ganham selos)' },
                { value: 'paused', label: 'Pausado' },
                { value: 'archived', label: 'Arquivado' },
              ]}
            />
          </section>

          <button type="submit" className="button button--primary button--block" disabled={isSaving}>
            {isSaving ? 'Salvando…' : 'Salvar programa'}
          </button>
          <button type="button" className="button button--ghost button--block" onClick={() => setForm(null)}>
            Cancelar
          </button>
        </form>
      </div>
    );
  }

  const programs = data?.programs ?? [];

  return (
    <div className="page">
      <PageHeader title="Recompensas" subtitle="Seus programas de fidelidade e prêmios." />
      {message && <Banner tone={message.tone}>{message.text}</Banner>}
      {isFirstAccess && programs.length === 0 && <Banner tone="info">Bem-vindo(a)! Comece escolhendo um modelo abaixo — dá para mudar tudo depois.</Banner>}
      {isLoading && <LoadingList />}
      {errorMessage && <ErrorState message={errorMessage} onRetry={reload} />}

      {programs.map((program) => (
        <article key={program.programId} className="card">
          <div className="row row--between">
            <h2 className="card__title">{program.name}</h2>
            <span className={`badge${program.status === 'active' ? '' : ' badge--accent'}`}>{program.status === 'active' ? 'Ativo' : 'Pausado'}</span>
          </div>
          <p className="muted">
            {ruleTypeLabels[program.ruleType]}
            {program.ruleType === 'perAmount' && program.amountPerStampCents ? ` (${formatMoney(program.amountPerStampCents)})` : ''} · cartão de{' '}
            {program.stampsRequired} selos
          </p>
          <ul className="list">
            {program.rewards.map((reward) => (
              <li key={reward.rewardId} className="list__item">
                <span>🎁 {reward.title}</span>
                <span className="muted">{reward.stampsCost} selos</span>
              </li>
            ))}
          </ul>
          <button type="button" className="button button--secondary" onClick={() => setForm(programToForm(program))}>
            Editar
          </button>
        </article>
      ))}

      {!isLoading && programs.length === 0 && !isFirstAccess && (
        <EmptyState icon="🎁" title="Nenhum programa ainda" description="Escolha um modelo pronto para começar em 1 minuto." />
      )}

      <section className="stack">
        <h2 className="card__title">Criar a partir de um modelo</h2>
        {rewardTemplates.map((template) => (
          <button
            key={template.templateName}
            type="button"
            className="card card--link"
            style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={() => setForm({ ...template.form, status: 'active' })}
          >
            <strong>{template.templateName}</strong>
            <span className="muted">{template.description}</span>
          </button>
        ))}
        <button
          type="button"
          className="button button--ghost"
          onClick={() =>
            setForm({
              name: '',
              description: '',
              ruleType: 'perPurchase',
              stampsRequired: '10',
              minPurchaseAmount: '0',
              amountPerStamp: '',
              eligibleSkus: '',
              maxStampsPerPurchase: '1',
              stampsExpireInDays: '',
              status: 'active',
              rewards: [{ ...emptyReward }],
            })
          }
        >
          Começar do zero
        </button>
      </section>
    </div>
  );
}
