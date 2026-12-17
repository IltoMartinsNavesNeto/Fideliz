import { useCallback, useState, type FormEvent } from 'react';
import { Banner } from '../../components/Feedback';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { QrScanner, isQrScannerSupported } from '../../components/QrScanner';
import { apiRequest, getErrorMessage } from '../../services/apiClient';
import type { EarnStampsResult } from '../../types/api';
import { parseMoneyToCents } from '../../utils/formatters';

type Mode = 'stamp' | 'redeem';

export function GiveStampPage() {
  const [mode, setMode] = useState<Mode>('stamp');
  const [isScanning, setIsScanning] = useState(false);
  const [customerCode, setCustomerCode] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [redemptionCode, setRedemptionCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const showError = useCallback((message: string) => setResult({ tone: 'error', text: message }), []);

  const giveStamps = useCallback(
    async (identifier: { qrToken: string } | { customerCode: string }) => {
      setIsSubmitting(true);
      setResult(null);
      try {
        const purchaseAmountCents = parseMoneyToCents(purchaseAmount);
        const response = await apiRequest<EarnStampsResult>('/v1/company/stamps', {
          method: 'POST',
          body: { ...identifier, ...(purchaseAmountCents !== undefined ? { purchaseAmountCents } : {}) },
        });
        const customerName = response.customerFirstName || 'Cliente';
        if (response.totalStampsEarned === 0) {
          setResult({ tone: 'error', text: `Essa compra não gera selo pelas regras do programa (${customerName}).` });
        } else {
          const unlocked = response.programs.flatMap((program) => program.rewardsUnlocked.map((reward) => reward.title));
          const balances = response.programs.map((program) => `${program.stampsBalance}/${program.stampsRequired}`).join(', ');
          setResult({
            tone: 'success',
            text: `✅ +${response.totalStampsEarned} selo(s) para ${customerName}. Saldo: ${balances}.${unlocked.length ? ` 🎁 Liberou: ${unlocked.join(', ')}!` : ''}`,
          });
        }
        setCustomerCode('');
        setPurchaseAmount('');
      } catch (error) {
        showError(getErrorMessage(error));
      } finally {
        setIsSubmitting(false);
        setIsScanning(false);
      }
    },
    [purchaseAmount, showError],
  );

  const handleScan = useCallback((qrToken: string) => void giveStamps({ qrToken }), [giveStamps]);

  function handleCodeSubmit(event: FormEvent) {
    event.preventDefault();
    void giveStamps({ customerCode: customerCode.trim().toUpperCase() });
  }

  async function handleRedemptionSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setResult(null);
    try {
      const response = await apiRequest<{ rewardTitle: string; customerFirstName: string; stampsBalance: number }>(
        '/v1/company/redemptions/confirm',
        { method: 'POST', body: { code: redemptionCode.trim().toUpperCase() } },
      );
      setResult({
        tone: 'success',
        text: `🎁 Entregue "${response.rewardTitle}" para ${response.customerFirstName}. Saldo restante: ${response.stampsBalance} selo(s).`,
      });
      setRedemptionCode('');
    } catch (error) {
      showError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="page">
      <PageHeader title="Caixa" subtitle="Dê selos ou confirme um prêmio." />

      <div className="segmented" role="group" aria-label="O que você quer fazer">
        <button type="button" className="segmented__option" aria-pressed={mode === 'stamp'} onClick={() => setMode('stamp')}>
          Dar selo
        </button>
        <button type="button" className="segmented__option" aria-pressed={mode === 'redeem'} onClick={() => setMode('redeem')}>
          Confirmar prêmio
        </button>
      </div>

      {result && <Banner tone={result.tone}>{result.text}</Banner>}

      {mode === 'stamp' ? (
        <>
          <div className="card">
            <FormField
              label="Valor da compra (opcional)"
              inputMode="decimal"
              placeholder="Ex.: 25,90"
              hint="Informe se o seu programa depende do valor."
              value={purchaseAmount}
              onChange={(event) => setPurchaseAmount(event.target.value)}
            />
            {isQrScannerSupported &&
              (isScanning ? (
                <>
                  <QrScanner onScan={handleScan} onError={showError} />
                  <button type="button" className="button button--secondary button--block" onClick={() => setIsScanning(false)}>
                    Cancelar leitura
                  </button>
                </>
              ) : (
                <button type="button" className="button button--primary button--block" disabled={isSubmitting} onClick={() => setIsScanning(true)}>
                  📷 Ler QR do cliente
                </button>
              ))}
          </div>

          <form className="card" onSubmit={handleCodeSubmit}>
            <FormField
              label="Ou digite o código do cliente"
              placeholder="FDZXXXXXX"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={9}
              value={customerCode}
              onChange={(event) => setCustomerCode(event.target.value.toUpperCase())}
            />
            <button type="submit" className="button button--secondary button--block" disabled={isSubmitting || customerCode.trim().length !== 9}>
              {isSubmitting ? 'Enviando…' : 'Dar selo'}
            </button>
          </form>
        </>
      ) : (
        <form className="card" onSubmit={handleRedemptionSubmit}>
          <FormField
            label="Código de resgate que o cliente mostrou"
            placeholder="6 letras/números"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={6}
            value={redemptionCode}
            onChange={(event) => setRedemptionCode(event.target.value.toUpperCase())}
          />
          <button type="submit" className="button button--accent button--block" disabled={isSubmitting || redemptionCode.trim().length !== 6}>
            {isSubmitting ? 'Confirmando…' : 'Confirmar e entregar prêmio'}
          </button>
        </form>
      )}
    </div>
  );
}
