import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { Banner } from '../../components/Feedback';
import { FormField } from '../../components/FormField';
import { getErrorMessage } from '../../services/apiClient';
import type { AccountType } from '../../types/api';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const [accountType, setAccountType] = useState<AccountType>(searchParams.get('tipo') === 'empresa' ? 'business' : 'customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const user = await signIn(email, password, accountType);
      const isCashier = user.businessRole === 'cashier';
      navigate(user.accountType === 'business' ? (isCashier ? '/empresa/dar-selo' : '/empresa') : '/cliente', { replace: true });
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page page--centered">
      <Link to="/" className="brand" style={{ textDecoration: 'none' }}>
        <img src="/icons/logo-carimbo.svg" alt="" width={48} height={48} />
        Fideliz
      </Link>
      <div className="page-header">
        <h1 className="page-header__title">Entrar</h1>
        <p className="page-header__subtitle">Escolha como você quer entrar.</p>
      </div>

      <div className="segmented" role="group" aria-label="Tipo de conta">
        <button type="button" className="segmented__option" aria-pressed={accountType === 'customer'} onClick={() => setAccountType('customer')}>
          Sou cliente
        </button>
        <button type="button" className="segmented__option" aria-pressed={accountType === 'business'} onClick={() => setAccountType('business')}>
          Sou empresa
        </button>
      </div>

      <form className="card" onSubmit={handleSubmit} noValidate>
        {errorMessage && <Banner tone="error">{errorMessage}</Banner>}
        <FormField
          label="E-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <FormField
          label="Senha"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <button type="submit" className="button button--primary button--block" disabled={isSubmitting || !email || !password}>
          {isSubmitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>

      <p className="muted" style={{ textAlign: 'center' }}>
        Ainda não tem conta?{' '}
        <Link to={accountType === 'business' ? '/cadastro/empresa' : '/cadastro/cliente'}>
          {accountType === 'business' ? 'Cadastre sua empresa' : 'Crie a sua grátis'}
        </Link>
      </p>
    </div>
  );
}
