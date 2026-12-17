import { useEffect, useRef, useState } from 'react';

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorInstance;

const BarcodeDetectorApi = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;

export const isQrScannerSupported = Boolean(BarcodeDetectorApi && navigator.mediaDevices?.getUserMedia);

interface QrScannerProps {
  onScan: (value: string) => void;
  onError: (message: string) => void;
}

/** Usa o leitor nativo do navegador (sem biblioteca pesada). Onde não existir, o caixa digita o código. */
export function QrScanner({ onScan, onError }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!BarcodeDetectorApi) return;
    const detector = new BarcodeDetectorApi({ formats: ['qr_code'] });
    let mediaStream: MediaStream | null = null;
    let animationFrameId = 0;
    let isActive = true;

    const scanFrame = async () => {
      const video = videoRef.current;
      if (!isActive || !video) return;
      if (video.readyState >= 2) {
        const [barcode] = await detector.detect(video).catch(() => []);
        if (barcode?.rawValue) {
          isActive = false;
          onScan(barcode.rawValue);
          return;
        }
      }
      animationFrameId = requestAnimationFrame(() => void scanFrame());
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (stream) => {
        mediaStream = stream;
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsReady(true);
        void scanFrame();
      })
      .catch(() => onError('Não conseguimos abrir a câmera. Libere a permissão ou digite o código do cliente.'));

    return () => {
      isActive = false;
      cancelAnimationFrame(animationFrameId);
      mediaStream?.getTracks().forEach((track) => track.stop());
    };
  }, [onScan, onError]);

  return (
    <div className="stack">
      <video ref={videoRef} className="scanner-video" muted playsInline aria-label="Câmera para ler o QR do cliente" />
      {!isReady && <p className="muted">Abrindo a câmera…</p>}
    </div>
  );
}
