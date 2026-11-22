import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';

const QR_OPTS = { errorCorrectionLevel: 'M' as const, margin: 2 };

/** File-name friendly version of a label. */
function fileSlug(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'qr';
}

function download(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * QR code rendered as inline SVG (crisp at any size, prints well), with optional
 * PNG / SVG download and copy-link actions.
 */
export function QrCode({
  value,
  label,
  size = 180,
  actions = true,
}: {
  value: string;
  label: string;
  size?: number;
  actions?: boolean;
}) {
  const { t } = useTranslation();
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(value, { ...QR_OPTS, type: 'svg', color: { dark: '#000000', light: '#ffffff' } })
      .then((out) => { if (!cancelled) setSvg(out); })
      .catch(() => { if (!cancelled) setSvg(''); });
    return () => { cancelled = true; };
  }, [value]);

  async function downloadPng() {
    const url = await QRCode.toDataURL(value, { ...QR_OPTS, width: 1024 });
    download(url, `${fileSlug(label)}.png`);
  }

  function downloadSvg() {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    download(url, `${fileSlug(label)}.svg`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy() {
    await navigator.clipboard?.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className="rounded-xl bg-white p-2 [&>svg]:w-full [&>svg]:h-full"
        style={{ width: size, height: size }}
        role="img"
        aria-label={t('qr.ariaLabel', { label })}
        data-testid="qr-code"
        data-value={value}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {actions && (
        <div className="flex items-center gap-1.5 flex-wrap justify-center print:hidden">
          <ActionButton onClick={downloadPng}>PNG</ActionButton>
          <ActionButton onClick={downloadSvg} disabled={!svg}>SVG</ActionButton>
          <ActionButton onClick={copy}>{copied ? t('qr.copied') : t('common.copyLink')}</ActionButton>
        </div>
      )}
    </div>
  );
}

function ActionButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="h-7 px-2.5 rounded-md bg-white/[0.04] border border-white/10 text-[11px] text-zinc-300 hover:bg-white/[0.08] disabled:opacity-40"
      {...rest}
    >
      {children}
    </button>
  );
}
