import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Banner } from '../../components/Feedback';
import { FormField, SelectField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { useApiData } from '../../hooks/useApiData';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { ApiKey, CompanyProfile, TeamMember } from '../../types/api';
import { formatDateTime } from '../../utils/formatters';

const roleLabels = { owner: 'Dono(a)', manager: 'Gerente', cashier: 'Caixa' } as const;

type Feedback = { tone: 'success' | 'error'; text: string } | null;

function SecretOnce({ label, value }: { label: string; value: string }) {
  return (
    <div className="stack">
      <Banner tone="info">⚠️ Copie agora: {label} não será mostrado de novo.</Banner>
      <p className="secret-box">{value}</p>
      <button type="button" className="button button--secondary button--small" onClick={() => void navigator.clipboard.writeText(value)}>
        Copiar
      </button>
    </div>
  );
}

function IntegrationsSection() {
  const apiKeysData = useApiData<{ apiKeys: ApiKey[] }>('/v1/company/api-keys');
  const companyData = useApiData<{ company: CompanyProfile }>('/v1/company/me');
  const [newKeyName, setNewKeyName] = useState('');
  const [createdKey, setCreatedKey] = useState<ApiKey | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookSecret, setWebhookSecret] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function runAction(action: () => Promise<void>, successText: string) {
    setFeedback(null);
    try {
      await action();
      setFeedback({ tone: 'success', text: successText });
    } catch (error) {
      setFeedback({ tone: 'error', text: getErrorMessage(error) });
    }
  }

  const createKey = (event: FormEvent) => {
    event.preventDefault();
    void runAction(async () => {
      const response = await apiRequest<{ apiKey: ApiKey }>('/v1/company/api-keys', { method: 'POST', body: { name: newKeyName } });
      setCreatedKey(response.apiKey);
      setNewKeyName('');
      await apiKeysData.reload();
    }, 'Chave criada.');
  };

  const revokeKey = (apiKey: ApiKey) => {
    if (!window.confirm(`Revogar a chave "${apiKey.name}"? O sistema que usa essa chave para de funcionar na hora.`)) return;
    void runAction(async () => {
      await apiRequest(`/v1/company/api-keys/${apiKey.apiKeyId}`, { method: 'DELETE' });
      await apiKeysData.reload();
    }, 'Chave revogada.');
  };

  const saveWebhook = (event: FormEvent) => {
    event.preventDefault();
    void runAction(async () => {
      const response = await apiRequest<{ webhookSecret: string }>('/v1/company/webhook', { method: 'PUT', body: { webhookUrl } });
      setWebhookSecret(response.webhookSecret);
      await companyData.reload();
    }, 'Webhook salvo.');
  };

  const testWebhook = () =>
    void runAction(async () => {
      const response = await apiRequest<{ delivered: boolean }>('/v1/company/webhook/test', { method: 'POST' });
      if (!response.delivered) throw new Error('Seu sistema não respondeu com sucesso.');
    }, 'Teste entregue com sucesso!');

  return (
    <section className="card">
      <h2 className="card__title">Integrações (PDV / pagamento)</h2>
      <p className="muted">
        Conecte seu sistema de vendas para dar selos automaticamente a cada pagamento. Guia técnico em <code>docs/api-integracao.md</code>.
      </p>
      {feedback && <Banner tone={feedback.tone}>{feedback.text}</Banner>}
      {createdKey?.signingSecret && <SecretOnce label="o segredo da chave" value={`keyId: ${createdKey.keyId}\nsegredo: ${createdKey.signingSecret}`} />}

      <ul className="list">
        {(apiKeysData.data?.apiKeys ?? []).map((apiKey) => (
          <li key={apiKey.apiKeyId} className="list__item">
            <div>
              <strong>{apiKey.name}</strong>
              <p className="muted">
                {apiKey.keyId} · {apiKey.revokedAt ? 'revogada' : apiKey.lastUsedAt ? `usada ${formatDateTime(apiKey.lastUsedAt)}` : 'nunca usada'}
              </p>
            </div>
            {!apiKey.revokedAt && (
              <button type="button" className="button button--danger button--small" onClick={() => revokeKey(apiKey)}>
                Revogar
              </button>
            )}
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={createKey}>
        <div style={{ flex: 1 }}>
          <FormField label="Nova chave de API" placeholder="Ex.: PDV loja centro" value={newKeyName} onChange={(event) => setNewKeyName(event.target.value)} />
        </div>
        <button type="submit" className="button button--primary" style={{ alignSelf: 'flex-end' }} disabled={newKeyName.trim().length < 2}>
          Criar
        </button>
      </form>

      <form className="stack" onSubmit={saveWebhook}>
        <FormField
          label="Webhook (seu sistema recebe avisos)"
          type="url"
          placeholder="https://seusistema.com.br/fideliz"
          hint={companyData.data?.company.webhookUrl ? `Atual: ${companyData.data.company.webhookUrl}` : 'Avisamos quando o cliente ganha selo ou resgata prêmio.'}
          value={webhookUrl}
          onChange={(event) => setWebhookUrl(event.target.value)}
        />
        {webhookSecret && <SecretOnce label="o segredo do webhook" value={webhookSecret} />}
        <div className="row">
          <button type="submit" className="button button--secondary" disabled={!webhookUrl}>
            Salvar webhook
          </button>
          {companyData.data?.company.webhookUrl && (
            <button type="button" className="button button--ghost" onClick={testWebhook}>
              Enviar teste
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function TeamSection() {
  const teamData = useApiData<{ team: TeamMember[] }>('/v1/company/team');
  const [member, setMember] = useState({ name: '', email: '', password: '', businessRole: 'cashier' });
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function addMember(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/v1/company/team', { method: 'POST', body: member });
      setMember({ name: '', email: '', password: '', businessRole: 'cashier' });
      setFeedback({ tone: 'success', text: 'Pessoa adicionada à equipe.' });
      await teamData.reload();
    } catch (error) {
      setFeedback({ tone: 'error', text: getErrorMessage(error) });
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">Equipe</h2>
      <p className="muted">Caixa só dá selos e confirma prêmios. Gerente também cria recompensas e eventos.</p>
      {feedback && <Banner tone={feedback.tone}>{feedback.text}</Banner>}
      <ul className="list">
        {(teamData.data?.team ?? []).map((teamMember) => (
          <li key={teamMember.userId} className="list__item">
            <div>
              <strong>{teamMember.name}</strong>
              <p className="muted">{teamMember.email}</p>
            </div>
            <span className="badge">{roleLabels[teamMember.businessRole]}</span>
          </li>
        ))}
      </ul>
      <form className="stack" onSubmit={addMember}>
        <FormField label="Nome" value={member.name} onChange={(event) => setMember({ ...member, name: event.target.value })} />
        <FormField label="E-mail" type="email" autoComplete="off" value={member.email} onChange={(event) => setMember({ ...member, email: event.target.value })} />
        <FormField
          label="Senha inicial"
          type="password"
          autoComplete="new-password"
          hint="Mínimo 10 caracteres com letras e números."
          value={member.password}
          onChange={(event) => setMember({ ...member, password: event.target.value })}
        />
        <SelectField
          label="Função"
          value={member.businessRole}
          onChange={(value) => setMember({ ...member, businessRole: value })}
          options={[
            { value: 'cashier', label: 'Caixa' },
            { value: 'manager', label: 'Gerente' },
          ]}
        />
        <button type="submit" className="button button--secondary">
          Adicionar à equipe
        </button>
      </form>
    </section>
  );
}

export function CompanySettingsPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const isOwner = user?.businessRole === 'owner';
  const isManager = isOwner || user?.businessRole === 'manager';

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="page">
      <PageHeader title="Ajustes" subtitle={user?.companyName} />
      <div className="card">
        <p className="card__title">{user?.name}</p>
        <p className="muted">
          {user?.email} · {user?.businessRole ? roleLabels[user.businessRole] : ''}
        </p>
        {isManager && (
          <Link to="/empresa/clientes" className="button button--secondary button--block">
            Ver clientes
          </Link>
        )}
      </div>
      {isOwner && <TeamSection />}
      {isOwner && <IntegrationsSection />}
      <button type="button" className="button button--ghost button--block" onClick={handleSignOut}>
        Sair da conta
      </button>
    </div>
  );
}
