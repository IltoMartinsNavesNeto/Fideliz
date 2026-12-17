import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Banner } from '../../components/Feedback';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { ApiError, apiRequest, getErrorMessage } from '../../services/apiClient';
import type { SessionResponse } from '../../types/api';

const initialForm = { name: '', email: '', password: '', document: '', birthDate: '', marketingOptIn: false, acceptedTerms: false };

export function RegisterCustomerPage() {
  const [form, setForm] = useState(initialForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { startSession } = useAuth();
  const navigate = useNavigate();

  const updateField = <K extends keyof typeof initialForm>(field: K, value: (typeof initialForm)[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});
    try {
      const session = await apiRequest<SessionResponse>('/v1/auth/customers/register', {
        method: 'POST',
        body: {
          name: form.name,
          email: form.email,
          password: form.password,
          marketingOptIn: form.marketingOptIn,
          acceptedTerms: form.acceptedTerms,
          ...(form.document ? { document: form.document } : {}),
          ...(form.birthDate ? { birthDate: form.birthDate } : {}),
        },
      });
      startSession(session);
      navigate('/cliente/explorar', { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.issues.length > 0) {
        setFieldErrors(Object.fromEntries(error.issues.map((issue) => [issue.field, issue.message])));
      }
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page">
      <PageHeader title="Criar conta" subtitle="Leva menos de 1 minuto." showBack />
      <form className="card" onSubmit={handleSubmit} noValidate>
        {errorMessage && <Banner tone="error">{errorMessage}</Banner>}
        <FormField label="Seu nome" autoComplete="name" required value={form.name} errorMessage={fieldErrors.name} onChange={(event) => updateField('name', event.target.value)} />
        <FormField
          label="E-mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={form.email}
          errorMessage={fieldErrors.email}
          onChange={(event) => updateField('email', event.target.value)}
        />
        <FormField
          label="Senha"
          type="password"
          autoComplete="new-password"
          required
          hint="Pelo menos 10 caracteres, com letras e números."
          value={form.password}
          errorMessage={fieldErrors.password}
          onChange={(event) => updateField('password', event.target.value)}
        />
        <FormField
          label="CPF (opcional)"
          inputMode="numeric"
          autoComplete="off"
          hint="Com o CPF, a loja dá seus selos direto no caixa. Ele fica criptografado."
          value={form.document}
          errorMessage={fieldErrors.document}
          onChange={(event) => updateField('document', event.target.value)}
        />
        <FormField
          label="Data de nascimento (opcional)"
          type="date"
          autoComplete="bday"
          hint="Para você ganhar presentes no seu aniversário."
          value={form.birthDate}
          errorMessage={fieldErrors.birthDate}
          onChange={(event) => updateField('birthDate', event.target.value)}
        />
        <label className="checkbox">
          <input type="checkbox" checked={form.marketingOptIn} onChange={(event) => updateField('marketingOptIn', event.target.checked)} />
          Quero receber novidades e promoções das lojas em que tenho cartão.
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.acceptedTerms} onChange={(event) => updateField('acceptedTerms', event.target.checked)} />
          Li e aceito os Termos de Uso e a Política de Privacidade.
        </label>
        <button type="submit" className="button button--primary button--block" disabled={isSubmitting || !form.acceptedTerms}>
          {isSubmitting ? 'Criando conta…' : 'Criar minha conta'}
        </button>
      </form>
      <p className="muted" style={{ textAlign: 'center' }}>
        Já tem conta? <Link to="/entrar?tipo=cliente">Entrar</Link>
      </p>
    </div>
  );
}
