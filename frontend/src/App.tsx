import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { RequireAuth } from './components/RequireAuth';
import { CampaignsPage } from './pages/company/CampaignsPage';
import { CompanyCustomersPage } from './pages/company/CompanyCustomersPage';
import { CompanyDashboardPage } from './pages/company/CompanyDashboardPage';
import { CompanySettingsPage } from './pages/company/CompanySettingsPage';
import { GiveStampPage } from './pages/company/GiveStampPage';
import { ProgramsPage } from './pages/company/ProgramsPage';
import { CardDetailPage } from './pages/customer/CardDetailPage';
import { CustomerHomePage } from './pages/customer/CustomerHomePage';
import { CustomerProfilePage } from './pages/customer/CustomerProfilePage';
import { DiscoverPage } from './pages/customer/DiscoverPage';
import { FeedPage } from './pages/customer/FeedPage';
import { MyQrPage } from './pages/customer/MyQrPage';
import { LoginPage } from './pages/public/LoginPage';
import { RegisterCompanyPage } from './pages/public/RegisterCompanyPage';
import { RegisterCustomerPage } from './pages/public/RegisterCustomerPage';
import { WelcomePage } from './pages/public/WelcomePage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/entrar" element={<LoginPage />} />
      <Route path="/cadastro/cliente" element={<RegisterCustomerPage />} />
      <Route path="/cadastro/empresa" element={<RegisterCompanyPage />} />

      <Route
        path="/cliente"
        element={
          <RequireAuth accountType="customer">
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<CustomerHomePage />} />
        <Route path="cartoes/:cardId" element={<CardDetailPage />} />
        <Route path="explorar" element={<DiscoverPage />} />
        <Route path="meu-qr" element={<MyQrPage />} />
        <Route path="novidades" element={<FeedPage />} />
        <Route path="perfil" element={<CustomerProfilePage />} />
      </Route>

      <Route
        path="/empresa"
        element={
          <RequireAuth accountType="business">
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<CompanyDashboardPage />} />
        <Route path="dar-selo" element={<GiveStampPage />} />
        <Route path="programa" element={<ProgramsPage />} />
        <Route path="eventos" element={<CampaignsPage />} />
        <Route path="clientes" element={<CompanyCustomersPage />} />
        <Route path="ajustes" element={<CompanySettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
