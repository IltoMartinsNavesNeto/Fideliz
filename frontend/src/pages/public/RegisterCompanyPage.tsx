import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Banner } from '../../components/Feedback';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { ApiError, apiRequest, getErrorMessage } from '../../services/apiClient';
import type { SessionResponse } from '../../types/api';

const initialForm = {
  companyName: '',
  companyDocument: '',
  category: '',
  city: '',
  ownerName: '',
  email: '',
  password: '',
  acceptedTerms: false,
};

export function RegisterCompanyPage() {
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
      const { category, city, ...requiredFields } = form;
      const session = await apiRequest<SessionResponse>('/v1/auth/companies/register', {
        method: 'POST',
        body: { ...requiredFields, ...(category ? { category } : {}), ...(city ? { city } : {}) },
      });
      startSession(session);
      navigate('/empresa/programa?primeiro=1', { replace: true });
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
      <PageHeader title="Cadastrar empresa" subtitle="Depois você cria seu cartão fidelidade em 2 minutos." showBack />
      <form className="card" onSubmit={handleSubmit} noValidate>
        {errorMessage && <Banner tone="error">{errorMessage}</Banner>}
        <h2 className="card__title">Sobre a empresa</h2>
        <FormField label="Nome da empresa" autoComplete="organization" value={form.companyName} errorMessage={fieldErrors.companyName} onChange={(event) => updateField('companyName', event.target.value)} />
        <FormField label="CNPJ" inputMode="numeric" value={form.companyDocument} errorMessage={fieldErrors.companyDocument} onChange={(event) => updateField('companyDocument', event.target.value)} />
        <div className="grid-2">
          <FormField label="Segmento" placeholder="Ex.: Cafeteria" value={form.category} onChange={(event) => updateField('category', event.target.value)} />
          <FormField label="Cidade" autoComplete="address-level2" value={form.city} onChange={(event) => updateField('city', event.target.value)} />
        </div>

        <h2 className="card__title">Seu acesso (dono)</h2>
        <FormField label="Seu nome" autoComplete="name" value={form.ownerName} errorMessage={fieldErrors.ownerName} onChange={(event) => updateField('ownerName', event.target.value)} />
        <FormField label="E-mail" type="email" inputMode="email" autoComplete="email" value={form.email} errorMessage={fieldErrors.email} onChange={(event) => updateField('email', event.target.value)} />
        <FormField
          label="Senha"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 10 caracteres, com letras e números."
          value={form.password}
          errorMessage={fieldErrors.password}
          onChange={(event) => updateField('password', event.target.value)}
        />
        <label className="checkbox">
          <input type="checkbox" checked={form.acceptedTerms} onChange={(event) => updateField('acceptedTerms', event.target.checked)} />
          Li e aceito os Termos de Uso, a Política de Privacidade e o Acordo de Tratamento de Dados (LGPD).
        </label>
        <button type="submit" className="button button--primary button--block" disabled={isSubmitting || !form.acceptedTerms}>
          {isSubmitting ? 'Cadastrando…' : 'Cadastrar empresa'}
        </button>
      </form>
      <p className="muted" style={{ textAlign: 'center' }}>
        Já tem cadastro? <Link to="/entrar?tipo=empresa">Entrar</Link>
      </p>
    </div>
  );
}
