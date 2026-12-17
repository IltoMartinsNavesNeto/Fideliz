import { useState, type FormEvent } from 'react';
import { Banner, EmptyState, ErrorState, LoadingList } from '../../components/Feedback';
import { FormField, SelectField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { Campaign, CampaignStatus, CampaignType, Program } from '../../types/api';
import { campaignTypeLabels, formatDate } from '../../utils/formatters';

interface CampaignForm {
  campaignId?: string;
  campaignType: CampaignType;
  title: string;
  message: string;
  programId: string;
  bonusStamps: string;
  stampMultiplier: string;
  startsAt: string;
  endsAt: string;
  status: CampaignStatus;
}

const toLocalInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const daysFromNow = (days: number) => toLocalInput(new Date(Date.now() + days * 86_400_000));

const eventTemplates: { templateName: string; form: Omit<CampaignForm, 'status' | 'programId'> }[] = [
  {
    templateName: '🎂 Feliz aniversário',
    form: { campaignType: 'birthday', title: 'Feliz aniversário! 🎂', message: 'Seu presente chegou: selos extras no seu cartão. Aproveite o dia!', bonusStamps: '2', stampMultiplier: '1', startsAt: daysFromNow(0), endsAt: '' },
  },
  {
    templateName: '👋 Boas-vindas',
    form: { campaignType: 'welcome', title: 'Bem-vindo(a)!', message: 'Você ganhou 1 selo de presente por entrar no nosso cartão.', bonusStamps: '1', stampMultiplier: '1', startsAt: daysFromNow(0), endsAt: '' },
  },
  {
    templateName: '✖️ Fim de semana em dobro',
    form: { campaignType: 'doubleStamps', title: 'Selo em dobro no fim de semana!', message: 'Toda compra vale 2x selos até domingo.', bonusStamps: '0', stampMultiplier: '2', startsAt: daysFromNow(0), endsAt: daysFromNow(3) },
  },
  {
    templateName: '➕ Semana do bônus',
    form: { campaignType: 'bonusStamps', title: '+1 selo em toda compra', message: 'Nesta semana cada compra rende 1 selo extra.', bonusStamps: '1', stampMultiplier: '1', startsAt: daysFromNow(0), endsAt: daysFromNow(7) },
  },
  {
    templateName: '📣 Ação de marketing',
    form: { campaignType: 'marketing', title: 'Novidade no cardápio!', message: 'Venha provar nosso lançamento. Mostre o app e ganhe uma degustação.', bonusStamps: '0', stampMultiplier: '1', startsAt: daysFromNow(0), endsAt: daysFromNow(15) },
  },
];

function campaignToForm(campaign: Campaign): CampaignForm {
  return {
    campaignId: campaign.campaignId,
    campaignType: campaign.campaignType,
    title: campaign.title,
    message: campaign.message,
    programId: campaign.programId ?? '',
    bonusStamps: String(campaign.bonusStamps),
    stampMultiplier: String(campaign.stampMultiplier),
    startsAt: toLocalInput(new Date(campaign.startsAt)),
    endsAt: campaign.endsAt ? toLocalInput(new Date(campaign.endsAt)) : '',
    status: campaign.status,
  };
}

const statusLabels: Record<CampaignStatus, string> = { active: 'Ativo', paused: 'Pausado', ended: 'Encerrado' };

export function CampaignsPage() {
  const campaignsData = useApiData<{ campaigns: Campaign[] }>('/v1/company/campaigns');
  const programsData = useApiData<{ programs: Program[] }>('/v1/company/programs');
  const [form, setForm] = useState<CampaignForm | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const updateForm = <K extends keyof CampaignForm>(field: K, value: CampaignForm[K]) =>
    setForm((current) => (current ? { ...current, [field]: value } : current));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setIsSaving(true);
    setMessage(null);
    try {
      const payload = {
        campaignType: form.campaignType,
        title: form.title,
        message: form.message,
        ...(form.programId ? { programId: form.programId } : {}),
        bonusStamps: Number(form.bonusStamps) || 0,
        stampMultiplier: Number(form.stampMultiplier) || 1,
        startsAt: new Date(form.startsAt).toISOString(),
        ...(form.endsAt ? { endsAt: new Date(form.endsAt).toISOString() } : {}),
        status: form.status,
      };
      if (form.campaignId) await apiRequest(`/v1/company/campaigns/${form.campaignId}`, { method: 'PUT', body: payload });
      else await apiRequest('/v1/company/campaigns', { method: 'POST', body: payload });
      setForm(null);
      setMessage({ tone: 'success', text: 'Evento salvo!' });
      await campaignsData.reload();
    } catch (error) {
      setMessage({ tone: 'error', text: getErrorMessage(error) });
    } finally {
      setIsSaving(false);
    }
  }

  if (form) {
    const typeInfo = campaignTypeLabels[form.campaignType];
    const usesBonus = ['welcome', 'birthday', 'bonusStamps'].includes(form.campaignType);
    return (
      <div className="page">
        <PageHeader title={form.campaignId ? 'Editar evento' : 'Novo evento'} subtitle={typeInfo.hint} />
        {message && <Banner tone={message.tone}>{message.text}</Banner>}
        <form className="card" onSubmit={handleSubmit} noValidate>
          <SelectField
            label="Tipo de evento"
            value={form.campaignType}
            onChange={(value) => updateForm('campaignType', value as CampaignType)}
            options={Object.entries(campaignTypeLabels).map(([value, info]) => ({ value, label: `${info.icon} ${info.label}` }))}
          />
          <FormField label="Título" value={form.title} onChange={(event) => updateForm('title', event.target.value)} />
          <div className="field">
            <label className="field__label" htmlFor="campaign-message">
              Mensagem para o cliente
            </label>
            <textarea id="campaign-message" className="field__input" maxLength={280} value={form.message} onChange={(event) => updateForm('message', event.target.value)} />
            <span className="field__hint">{form.message.length}/280</span>
          </div>
          {usesBonus && (
            <FormField label="Selos de bônus" type="number" min={1} max={20} inputMode="numeric" value={form.bonusStamps} onChange={(event) => updateForm('bonusStamps', event.target.value)} />
          )}
          {form.campaignType === 'doubleStamps' && (
            <SelectField
              label="Multiplicador"
              value={form.stampMultiplier}
              onChange={(value) => updateForm('stampMultiplier', value)}
              options={[2, 3, 4, 5].map((multiplier) => ({ value: String(multiplier), label: `${multiplier}x selos` }))}
            />
          )}
          <SelectField
            label="Vale para"
            value={form.programId}
            onChange={(value) => updateForm('programId', value)}
            options={[{ value: '', label: 'Todos os programas' }, ...(programsData.data?.programs ?? []).map((program) => ({ value: program.programId, label: program.name }))]}
          />
          <div className="grid-2">
            <FormField label="Começa em" type="datetime-local" value={form.startsAt} onChange={(event) => updateForm('startsAt', event.target.value)} />
            <FormField label="Termina em" type="datetime-local" hint="Vazio = sem fim" value={form.endsAt} onChange={(event) => updateForm('endsAt', event.target.value)} />
          </div>
          <SelectField
            label="Situação"
            value={form.status}
            onChange={(value) => updateForm('status', value as CampaignStatus)}
            options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))}
          />
          <button type="submit" className="button button--primary button--block" disabled={isSaving}>
            {isSaving ? 'Salvando…' : 'Salvar evento'}
          </button>
          <button type="button" className="button button--ghost button--block" onClick={() => setForm(null)}>
            Cancelar
          </button>
        </form>
      </div>
    );
  }

  const campaigns = campaignsData.data?.campaigns ?? [];

  return (
    <div className="page">
      <PageHeader title="Eventos" subtitle="Aniversários, promoções e ações de marketing." />
      {message && <Banner tone={message.tone}>{message.text}</Banner>}
      {campaignsData.isLoading && <LoadingList />}
      {campaignsData.errorMessage && <ErrorState message={campaignsData.errorMessage} onRetry={campaignsData.reload} />}

      {!campaignsData.isLoading && campaigns.length === 0 && (
        <EmptyState icon="🎉" title="Nenhum evento ainda" description="Eventos trazem o cliente de volta. Comece pelo de aniversário!" />
      )}

      {campaigns.map((campaign) => (
        <article key={campaign.campaignId} className="card">
          <div className="row row--between">
            <span className="badge">
              {campaignTypeLabels[campaign.campaignType].icon} {campaignTypeLabels[campaign.campaignType].label}
            </span>
            <span className="muted">{statusLabels[campaign.status]}</span>
          </div>
          <h2 className="card__title">{campaign.title}</h2>
          <p className="muted">{campaign.message}</p>
          <p className="muted">
            De {formatDate(campaign.startsAt)}
            {campaign.endsAt ? ` até ${formatDate(campaign.endsAt)}` : ' · sem data de fim'}
          </p>
          <button type="button" className="button button--secondary" onClick={() => setForm(campaignToForm(campaign))}>
            Editar
          </button>
        </article>
      ))}

      <section className="stack">
        <h2 className="card__title">Criar a partir de um modelo</h2>
        {eventTemplates.map((template) => (
          <button
            key={template.templateName}
            type="button"
            className="card card--link"
            style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={() => setForm({ ...template.form, programId: '', status: 'active' })}
          >
            <strong>{template.templateName}</strong>
            <span className="muted">{campaignTypeLabels[template.form.campaignType].hint}</span>
          </button>
        ))}
      </section>
    </div>
  );
}
