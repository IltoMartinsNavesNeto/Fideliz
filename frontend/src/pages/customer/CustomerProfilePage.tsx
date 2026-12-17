import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Banner } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { apiRequest, getErrorMessage, setAccessToken } from '../../services/apiClient';
import type { UserProfile } from '../../types/api';

export function CustomerProfilePage() {
  const { user, updateUser, signOut } = useAuth();
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const navigate = useNavigate();

  if (!user) return null;

  async function toggleMarketing(marketingOptIn: boolean) {
    try {
      const response = await apiRequest<{ user: UserProfile }>('/v1/customer/account', { method: 'PATCH', body: { marketingOptIn } });
      updateUser(response.user);
      setMessage({ tone: 'success', text: 'Preferência salva.' });
    } catch (error) {
      setMessage({ tone: 'error', text: getErrorMessage(error) });
    }
  }

  async function downloadMyData() {
    try {
      const exportedData = await apiRequest<unknown>('/v1/customer/account/export');
      const fileUrl = URL.createObjectURL(new Blob([JSON.stringify(exportedData, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = fileUrl;
      link.download = 'meus-dados-fideliz.json';
      link.click();
      URL.revokeObjectURL(fileUrl);
    } catch (error) {
      setMessage({ tone: 'error', text: getErrorMessage(error) });
    }
  }

  async function deleteAccount() {
    const confirmation = window.prompt('Isso apaga sua conta e todos os seus selos, sem volta. Para confirmar, digite EXCLUIR');
    if (confirmation !== 'EXCLUIR') return;
    try {
      await apiRequest('/v1/customer/account', { method: 'DELETE' });
      setAccessToken(null);
      await signOut();
      navigate('/', { replace: true });
    } catch (error) {
      setMessage({ tone: 'error', text: getErrorMessage(error) });
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="page">
      <PageHeader title="Perfil" />
      {message && <Banner tone={message.tone}>{message.text}</Banner>}

      <div className="card">
        <p className="card__title">{user.name}</p>
        <p className="muted">{user.email}</p>
        {user.customerCode && (
          <p>
            Seu código: <strong>{user.customerCode}</strong>
          </p>
        )}
      </div>

      <div className="card">
        <h2 className="card__title">Privacidade</h2>
        <label className="checkbox">
          <input type="checkbox" checked={user.marketingOptIn} onChange={(event) => toggleMarketing(event.target.checked)} />
          Receber novidades e promoções das lojas em que tenho cartão.
        </label>
        <p className="muted">
          As lojas veem só seu primeiro nome e seu e-mail mascarado. CPF, telefone e data de nascimento ficam criptografados.
        </p>
        <button type="button" className="button button--secondary button--block" onClick={downloadMyData}>
          Baixar meus dados
        </button>
        <button type="button" className="button button--danger button--block" onClick={deleteAccount}>
          Excluir minha conta
        </button>
      </div>

      <button type="button" className="button button--ghost button--block" onClick={handleSignOut}>
        Sair da conta
      </button>
    </div>
  );
}
