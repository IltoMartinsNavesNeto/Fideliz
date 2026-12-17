import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '../../components/Feedback';
import { PageHeader } from '../../components/PageHeader';
import { apiRequest, getErrorMessage } from '../../services/apiClient';

interface QrTokenResponse {
  qrToken: string;
  expiresInSeconds: number;
  customerCode?: string;
}

/** Renova o QR antes de expirar: print do QR não serve para ganhar selo depois. */
const refreshMarginSeconds = 15;

export function MyQrPage() {
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [customerCode, setCustomerCode] = useState<string | undefined>();
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const generateQrCode = useCallback(async () => {
    setErrorMessage(null);
    try {
      const response = await apiRequest<QrTokenResponse>('/v1/customer/qr-token', { method: 'POST' });
      setQrImageUrl(await QRCode.toDataURL(response.qrToken, { margin: 1, width: 560, errorCorrectionLevel: 'M' }));
      setCustomerCode(response.customerCode);
      setSecondsLeft(response.expiresInSeconds - refreshMarginSeconds);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    void generateQrCode();
  }, [generateQrCode]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => {
      if (secondsLeft === 1) void generateQrCode();
      setSecondsLeft((current) => current - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, generateQrCode]);

  return (
    <div className="page">
      <PageHeader title="Meu QR" subtitle="Mostre no caixa para ganhar seus selos." />
      {errorMessage && <Banner tone="error">{errorMessage}</Banner>}

      <div className="qr-frame">
        {qrImageUrl ? <img src={qrImageUrl} alt="Seu QR code do Fideliz" /> : <div className="skeleton" style={{ width: 240, height: 240 }} />}
      </div>
      <p className="muted" style={{ textAlign: 'center' }} aria-live="polite">
        {secondsLeft > 0 ? `O QR se atualiza sozinho em ${secondsLeft}s` : 'Gerando QR…'}
      </p>

      {customerCode && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p className="muted">Sem câmera no caixa? Informe seu código:</p>
          <p className="code-display">{customerCode}</p>
        </div>
      )}

      <Banner tone="info">💡 Aumente o brilho da tela para o caixa ler mais rápido.</Banner>
    </div>
  );
}
