import { useEffect, useState } from 'react';
import { LanguageSelect } from '../ui/LanguageSelect';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import {
  cardUrl, deleteCard, forgetCard, formatSecret, loadCard, normalizeCode, normalizeSecret,
  parseCardUrl, renameCard, restoreCard, ensureLearner, type LearnerCard,
} from '../lib/learner';
import { Button } from '../ui';
import { loadCollectedFiches, type FicheGroup } from '../lib/fiches';
import { QrCamera } from '../ui/QrCamera';
import { errorText, pbStatus } from '../lib/errors';
import { i18n } from '../i18n';

/**
 * /carte — the learner ID card: show / save / rename / delete it, or bring an existing card
 * to this device (scan its QR, open its link /carte#c=…&s=…, or type code + key).
 */
export default function CardPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [card, setCard] = useState<LearnerCard | null>(() => loadCard());
  const [incoming, setIncoming] = useState<{ code: string; secret: string } | null>(() => parseCardUrl(location.hash));
  const [mode, setMode] = useState<'view' | 'type' | 'scan'>('view');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Never keep the secret in the address bar / history
  useEffect(() => {
    if (location.hash) navigate('/carte', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function applyCard(creds: { code: string; secret: string }) {
    setBusy(true);
    setError(null);
    try {
      setCard(await restoreCard(creds.code, creds.secret));
      setIncoming(null);
      setMode('view');
    } catch (err) {
      setError(pbStatus(err) === 400 ? t('card.errors.wrongCredentials') : errorText(err, t('card.errors.failed')));
    } finally {
      setBusy(false);
    }
  }

  async function createNow() {
    setBusy(true);
    setError(null);
    try {
      setCard(await ensureLearner());
    } catch (err) {
      setError(errorText(err, t('card.errors.createFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-base px-5 pb-10" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 32px)' }}>
      <div className="max-w-md mx-auto">
        <header className="flex items-center justify-between mb-6">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                  className="text-[12px] text-zinc-400 hover:text-zinc-200">← {t('common.back')}</button>
          <div className="flex items-center gap-3">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">{t('card.title')}</span>
            <LanguageSelect />
          </div>
        </header>

        {incoming && (
          <ConfirmIncoming
            creds={incoming}
            current={card}
            busy={busy}
            onConfirm={() => applyCard(incoming)}
            onCancel={() => setIncoming(null)}
          />
        )}

        {!incoming && mode === 'view' && card && (
          <>
            <CardView card={card} />
            <CardActions card={card} onChange={setCard} onForgotten={() => setCard(null)} />
            <MyFiches cardId={card.id} />
          </>
        )}

        {!incoming && mode === 'view' && !card && (
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 text-center">
            <h1 className="text-[22px] font-semibold heading-tight">{t('card.none.title')}</h1>
            <p className="mt-2 text-[13px] text-zinc-400 leading-relaxed">
              {t('card.none.text')}
            </p>
            <Button onClick={createNow} loading={busy} className="w-full mt-5">{t('card.none.create')}</Button>
          </div>
        )}

        {!incoming && mode === 'view' && (
          <div className="mt-8 rounded-2xl border border-white/10 p-4">
            <p className="text-[13px] font-semibold">{t('card.have.title')}</p>
            <p className="text-[12px] text-zinc-500 mt-1">{t('card.have.text')}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setMode('scan')}>{t('card.have.scan')}</Button>
              <Button variant="secondary" onClick={() => setMode('type')}>{t('card.have.type')}</Button>
            </div>
          </div>
        )}

        {mode === 'type' && (
          <TypeCard busy={busy} onSubmit={(c) => applyCard(c)} onCancel={() => setMode('view')} />
        )}

        {mode === 'scan' && (
          <div className="fixed inset-0 z-50 bg-black">
            <QrCamera
              onCode={(text) => {
                const creds = parseCardUrl(text);
                if (creds) {
                  setMode('view');
                  setIncoming(creds);
                }
              }}
              onError={() => { setMode('view'); setError(t('card.errors.cameraUnavailable')); }}
            />
            <p className="absolute top-0 inset-x-0 text-center text-white text-[14px] font-medium pt-16 drop-shadow">{t('card.scanHint')}</p>
            <div className="absolute bottom-10 inset-x-0 flex justify-center">
              <Button variant="secondary" onClick={() => setMode('view')}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}

        {error && <p className="mt-4 text-[13px] text-red-300" role="alert">{error}</p>}

        <p className="mt-10 text-center text-[11px] text-zinc-600">
          <Link to="/" className="hover:text-zinc-400">InSitu AR</Link> · {t('card.noPersonalData')}
        </p>
      </div>
    </div>
  );
}

/** Info sheets collected with this card, all quests together (links reopen them in their quest). */
function MyFiches({ cardId }: { cardId: string }) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<FicheGroup[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCollectedFiches()
      .then((g) => { if (!cancelled) setGroups(g); })
      .catch(() => { if (!cancelled) setGroups([]); /* offline */ });
    return () => { cancelled = true; };
  }, [cardId]);
  if (!groups || groups.length === 0) return null;
  return (
    <section className="mt-8" data-testid="my-fiches" aria-label={t('fiche.myFiches')}>
      <h2 className="text-[15px] font-semibold heading-tight">{t('fiche.myFiches')}</h2>
      <p className="text-[12px] text-zinc-500 mt-0.5">{t('card.fichesIntro')}</p>
      <div className="mt-3 space-y-4">
        {groups.map((g) => (
          <div key={g.questId}>
            <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium mb-1.5">{g.questTitle}</p>
            <ul className="space-y-1.5">
              {g.fiches.map((f) => (
                <li key={f.spotId}>
                  <Link to={`/e/${encodeURIComponent(g.slug)}?fiche=${f.spotId}`}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 hover:bg-white/[0.06]">
                    <span className="flex-1 min-w-0 text-[13px] font-medium text-zinc-100 truncate">{f.spotName}</span>
                    <span className="text-[11px] text-zinc-500 shrink-0">{t('fiche.items', { count: f.items })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function CardView({ card }: { card: LearnerCard }) {
  const { t } = useTranslation();
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(cardUrl(card), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg).catch(() => setSvg(''));
  }, [card]);

  return (
    <div data-testid="learner-card"
         className="relative rounded-3xl overflow-hidden p-6 border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.5)]"
         style={{ background: 'linear-gradient(135deg, #1d4ed8 0%, #4338ca 45%, #0f766e 100%)' }}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.18em] text-white/70 font-medium">{t('card.view.header')}</p>
          <h1 className="mt-3 text-[24px] font-semibold text-white heading-tight leading-tight break-words">{card.displayName}</h1>
          <p className="mt-4 text-[10px] uppercase tracking-wider text-white/60">{t('card.view.code')}</p>
          <p className="font-mono text-[26px] font-semibold text-white tracking-wider" data-testid="learner-code">{card.code}</p>
        </div>
        <div className="w-28 h-28 shrink-0 rounded-xl bg-white p-1.5 [&>svg]:w-full [&>svg]:h-full"
             aria-label={t('card.view.qrLabel')} role="img" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      <p className="mt-5 text-[11px] text-white/70 leading-relaxed">
        {t('card.view.hint')}
      </p>
    </div>
  );
}

function CardActions({ card, onChange, onForgotten }: { card: LearnerCard; onChange: (c: LearnerCard) => void; onForgotten: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState(card.displayName);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    const value = name.trim().slice(0, 60);
    if (!value || value === card.displayName) return;
    setSaving(true);
    try { onChange(await renameCard(value)); setMsg(t('card.actions.nameSaved')); } finally { setSaving(false); }
  }

  async function saveImage() {
    const blob = await renderCardPng(card);
    const file = new File([blob], t('card.actions.fileName', { code: card.code }), { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: t('card.actions.shareTitle') }); return; } catch { /* cancelled → download */ }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="mt-5 space-y-4">
      <Button onClick={saveImage} className="w-full">{t('card.actions.saveImage')}</Button>

      <div className="rounded-2xl border border-white/10 p-4 space-y-3">
        <label className="block text-[12px] text-zinc-400" htmlFor="card-name">{t('card.actions.displayName')}</label>
        <div className="flex gap-2">
          <input id="card-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
                 className="flex-1 h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-[14px] text-white" />
          <Button variant="secondary" onClick={save} loading={saving} className="!h-11">{t('card.actions.ok')}</Button>
        </div>
        {msg && <p className="text-[12px] text-emerald-400">{msg}</p>}
        <p className="text-[12px] text-zinc-500">
          {t('card.actions.key')}{' '}
          {showKey
            ? <code className="font-mono text-zinc-300" data-testid="learner-secret">{formatSecret(card.secret)}</code>
            : <button className="underline text-zinc-400" onClick={() => setShowKey(true)}>{t('card.actions.show')}</button>}
          <span className="block mt-1">{t('card.actions.keyHint')}</span>
        </p>
      </div>

      <div className="flex justify-between text-[12px]">
        <button className="text-zinc-500 hover:text-zinc-300"
                onClick={() => { if (confirm(t('card.actions.forgetConfirm'))) { forgetCard(); onForgotten(); } }}>
          {t('card.actions.forget')}
        </button>
        <button className="text-red-400/80 hover:text-red-300"
                onClick={async () => {
                  if (!confirm(t('card.actions.deleteConfirm'))) return;
                  await deleteCard();
                  onForgotten();
                }}>
          {t('card.actions.delete')}
        </button>
      </div>
    </div>
  );
}

function ConfirmIncoming({ creds, current, busy, onConfirm, onCancel }: {
  creds: { code: string; secret: string };
  current: LearnerCard | null;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const same = current?.code === creds.code;
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
      <h1 className="text-[20px] font-semibold heading-tight">
        <Trans i18nKey="card.incoming.title" values={{ code: creds.code }} components={{ mono: <span className="font-mono" /> }} />
      </h1>
      <p className="mt-2 text-[13px] text-zinc-400 leading-relaxed">
        {same ? t('card.incoming.same')
          : current ? t('card.incoming.replace', { code: current.code })
          : t('card.incoming.restore')}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button onClick={onConfirm} loading={busy}>{t('card.incoming.use')}</Button>
      </div>
    </div>
  );
}

function TypeCard({ busy, onSubmit, onCancel }: { busy: boolean; onSubmit: (c: { code: string; secret: string }) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const normalized = normalizeCode(code);
  const key = normalizeSecret(secret);
  return (
    <form className="mt-6 rounded-2xl border border-white/10 p-4 space-y-3"
          onSubmit={(e) => { e.preventDefault(); if (normalized && key.length >= 12) onSubmit({ code: normalized, secret: key }); }}>
      <label className="block text-[12px] text-zinc-400" htmlFor="card-code">{t('card.type.code')}</label>
      <input id="card-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="K7Q4-M2XD" autoCapitalize="characters"
             className="w-full h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 font-mono text-[15px] text-white uppercase" />
      <label className="block text-[12px] text-zinc-400" htmlFor="card-key">{t('card.type.key')}</label>
      <input id="card-key" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters"
             className="w-full h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 font-mono text-[15px] text-white uppercase" />
      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" loading={busy} disabled={!normalized || key.length < 12}>{t('card.type.submit')}</Button>
      </div>
    </form>
  );
}

/** Card as a PNG (1080×680): saved to the gallery or shared. Drawn by hand — no html2canvas here. */
async function renderCardPng(card: LearnerCard): Promise<Blob> {
  const W = 1080;
  const H = 680;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1d4ed8');
  g.addColorStop(0.45, '#4338ca');
  g.addColorStop(1, '#0f766e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 48);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 26px Inter, system-ui, sans-serif';
  ctx.fillText(i18n.t('card.png.header'), 64, 96);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 58px Inter, system-ui, sans-serif';
  let name = card.displayName;
  while (ctx.measureText(name).width > 560 && name.length > 3) name = name.slice(0, -2) + '…';
  ctx.fillText(name, 64, 200);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  ctx.fillText(i18n.t('card.png.code'), 64, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 72px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(card.code, 64, 380);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '400 24px Inter, system-ui, sans-serif';
  ctx.fillText(i18n.t('card.png.hint'), 64, 560);
  ctx.fillText(i18n.t('card.png.key', { key: formatSecret(card.secret) }), 64, 600);

  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, cardUrl(card), { width: 360, margin: 2, errorCorrectionLevel: 'M' });
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(W - 64 - 380, 110, 380, 380, 28);
  ctx.fill();
  ctx.drawImage(qr, W - 64 - 370, 120, 360, 360);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG'))), 'image/png'));
}
