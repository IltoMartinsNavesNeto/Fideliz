import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';

export function WelcomePage() {
  const { user, isRestoringSession } = useAuth();
  if (!isRestoringSession && user) return <Navigate to={user.accountType === 'business' ? '/empresa' : '/cliente'} replace />;

  return (
    <div className="page page--centered">
      <div className="brand brand--hero">
        <img src="/icons/logo-carimbo.svg" alt="" width={80} height={80} />
        Fideliz
      </div>
      <div className="stack">
        <h1 style={{ fontSize: 'var(--font-size-hero)', lineHeight: 1.15 }}>Seus cartões fidelidade, todos num só lugar.</h1>
        <p className="muted">Junte selos nas suas lojas favoritas e troque por prêmios. Sem papel, sem perder cartão.</p>
      </div>

      <div className="card">
        <h2 className="card__title">Sou cliente</h2>
        <p className="muted">Quero juntar selos e ganhar prêmios.</p>
        <Link to="/cadastro/cliente" className="button button--primary button--block">
          Criar minha conta grátis
        </Link>
        <Link to="/entrar?tipo=cliente" className="button button--ghost button--block">
          Já tenho conta
        </Link>
      </div>

      <div className="card">
        <h2 className="card__title">Tenho uma empresa</h2>
        <p className="muted">Quero fidelizar meus clientes com selos e recompensas.</p>
        <Link to="/cadastro/empresa" className="button button--secondary button--block">
          Cadastrar minha empresa
        </Link>
        <Link to="/entrar?tipo=empresa" className="button button--ghost button--block">
          Entrar como empresa
        </Link>
      </div>
    </div>
  );
}
