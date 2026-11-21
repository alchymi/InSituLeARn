import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  cardUrl, deleteCard, forgetCard, formatSecret, loadCard, normalizeCode, normalizeSecret,
  parseCardUrl, renameCard, restoreCard, ensureLearner, type LearnerCard,
} from '../lib/learner';
import { Button } from '../ui';
import { loadCollectedFiches, type FicheGroup } from '../lib/fiches';
import { QrCamera } from '../ui/QrCamera';

/**
 * /carte — the learner ID card: show / save / rename / delete it, or bring an existing card
 * to this device (scan its QR, open its link /carte#c=…&s=…, or type code + key).
 */
export default function CardPage() {
  const location = useLocation();
  const navigate = useNavigate();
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
      const status = (err as { status?: number }).status;
      setError(status === 400 ? 'Code ou clé incorrects (ou carte supprimée).' : (err as Error).message || 'Échec');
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
      setError((err as Error).message || 'Échec de la création');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-base px-5 pb-10" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 32px)' }}>
      <div className="max-w-md mx-auto">
        <header className="flex items-center justify-between mb-6">
          <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                  className="text-[12px] text-zinc-400 hover:text-zinc-200">← Retour</button>
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Carte apprenant</span>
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
            <h1 className="text-[22px] font-semibold heading-tight">Pas encore de carte</h1>
            <p className="mt-2 text-[13px] text-zinc-400 leading-relaxed">
              Ta carte apprenant est créée automatiquement à ta première découverte. Elle garde ta progression
              et tes résultats de quiz, sans email ni mot de passe.
            </p>
            <Button onClick={createNow} loading={busy} className="w-full mt-5">Créer ma carte maintenant</Button>
          </div>
        )}

        {!incoming && mode === 'view' && (
          <div className="mt-8 rounded-2xl border border-white/10 p-4">
            <p className="text-[13px] font-semibold">J'ai déjà une carte</p>
            <p className="text-[12px] text-zinc-500 mt-1">Reprends ta progression sur ce téléphone.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setMode('scan')}>Scanner ma carte</Button>
              <Button variant="secondary" onClick={() => setMode('type')}>Saisir le code</Button>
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
              onError={() => { setMode('view'); setError('Caméra indisponible.'); }}
            />
            <p className="absolute top-0 inset-x-0 text-center text-white text-[14px] font-medium pt-16 drop-shadow">Vise le QR code de ta carte</p>
            <div className="absolute bottom-10 inset-x-0 flex justify-center">
              <Button variant="secondary" onClick={() => setMode('view')}>Annuler</Button>
            </div>
          </div>
        )}

        {error && <p className="mt-4 text-[13px] text-red-300" role="alert">{error}</p>}

        <p className="mt-10 text-center text-[11px] text-zinc-600">
          <Link to="/" className="hover:text-zinc-400">InSitu AR</Link> · aucune donnée personnelle collectée
        </p>
      </div>
    </div>
  );
}

/** Info sheets collected with this card, all quests together (links reopen them in their quest). */
function MyFiches({ cardId }: { cardId: string }) {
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
    <section className="mt-8" data-testid="my-fiches" aria-label="Mes fiches">
      <h2 className="text-[15px] font-semibold heading-tight">Mes fiches</h2>
      <p className="text-[12px] text-zinc-500 mt-0.5">Collectées en découvrant les spots, gardées avec ta carte.</p>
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
                    <span className="text-[11px] text-zinc-500 shrink-0">{f.items} élément{f.items > 1 ? 's' : ''}</span>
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
          <p className="text-[10px] uppercase tracking-[0.18em] text-white/70 font-medium">Carte apprenant · InSitu</p>
          <h1 className="mt-3 text-[24px] font-semibold text-white heading-tight leading-tight break-words">{card.displayName}</h1>
          <p className="mt-4 text-[10px] uppercase tracking-wider text-white/60">Code</p>
          <p className="font-mono text-[26px] font-semibold text-white tracking-wider" data-testid="learner-code">{card.code}</p>
        </div>
        <div className="w-28 h-28 shrink-0 rounded-xl bg-white p-1.5 [&>svg]:w-full [&>svg]:h-full"
             aria-label="QR code de la carte" role="img" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
      <p className="mt-5 text-[11px] text-white/70 leading-relaxed">
        Scanne ce QR code pour reprendre ta progression sur un autre appareil. Garde-le pour toi : il donne accès à tes résultats.
      </p>
    </div>
  );
}

function CardActions({ card, onChange, onForgotten }: { card: LearnerCard; onChange: (c: LearnerCard) => void; onForgotten: () => void }) {
  const [name, setName] = useState(card.displayName);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    const value = name.trim().slice(0, 60);
    if (!value || value === card.displayName) return;
    setSaving(true);
    try { onChange(await renameCard(value)); setMsg('Nom enregistré.'); } finally { setSaving(false); }
  }

  async function saveImage() {
    const blob = await renderCardPng(card);
    const file = new File([blob], `carte-insitu-${card.code}.png`, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: 'Ma carte apprenant InSitu' }); return; } catch { /* cancelled → download */ }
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
      <Button onClick={saveImage} className="w-full">Enregistrer ma carte (image)</Button>

      <div className="rounded-2xl border border-white/10 p-4 space-y-3">
        <label className="block text-[12px] text-zinc-400" htmlFor="card-name">Nom affiché</label>
        <div className="flex gap-2">
          <input id="card-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
                 className="flex-1 h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 text-[14px] text-white" />
          <Button variant="secondary" onClick={save} loading={saving} className="!h-11">OK</Button>
        </div>
        {msg && <p className="text-[12px] text-emerald-400">{msg}</p>}
        <p className="text-[12px] text-zinc-500">
          Clé de la carte :{' '}
          {showKey
            ? <code className="font-mono text-zinc-300" data-testid="learner-secret">{formatSecret(card.secret)}</code>
            : <button className="underline text-zinc-400" onClick={() => setShowKey(true)}>afficher</button>}
          <span className="block mt-1">Code + clé permettent de saisir la carte à la main.</span>
        </p>
      </div>

      <div className="flex justify-between text-[12px]">
        <button className="text-zinc-500 hover:text-zinc-300"
                onClick={() => { if (confirm('Oublier la carte sur cet appareil ? Tu pourras la reprendre avec son QR code.')) { forgetCard(); onForgotten(); } }}>
          Oublier sur cet appareil
        </button>
        <button className="text-red-400/80 hover:text-red-300"
                onClick={async () => {
                  if (!confirm('Supprimer définitivement la carte, ta progression et tes résultats ?')) return;
                  await deleteCard();
                  onForgotten();
                }}>
          Supprimer ma carte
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
  const same = current?.code === creds.code;
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
      <h1 className="text-[20px] font-semibold heading-tight">Utiliser la carte <span className="font-mono">{creds.code}</span> ?</h1>
      <p className="mt-2 text-[13px] text-zinc-400 leading-relaxed">
        {same ? 'C\'est déjà la carte de cet appareil.'
          : current ? `La carte actuelle (${current.code}) sera oubliée sur cet appareil — garde son QR code si tu veux la reprendre.`
          : 'Ta progression et tes résultats associés à cette carte seront repris sur cet appareil.'}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button onClick={onConfirm} loading={busy}>Utiliser</Button>
      </div>
    </div>
  );
}

function TypeCard({ busy, onSubmit, onCancel }: { busy: boolean; onSubmit: (c: { code: string; secret: string }) => void; onCancel: () => void }) {
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const normalized = normalizeCode(code);
  const key = normalizeSecret(secret);
  return (
    <form className="mt-6 rounded-2xl border border-white/10 p-4 space-y-3"
          onSubmit={(e) => { e.preventDefault(); if (normalized && key.length >= 12) onSubmit({ code: normalized, secret: key }); }}>
      <label className="block text-[12px] text-zinc-400" htmlFor="card-code">Code (8 caractères)</label>
      <input id="card-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="K7Q4-M2XD" autoCapitalize="characters"
             className="w-full h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 font-mono text-[15px] text-white uppercase" />
      <label className="block text-[12px] text-zinc-400" htmlFor="card-key">Clé (16 caractères)</label>
      <input id="card-key" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters"
             className="w-full h-11 px-3 rounded-xl bg-white/[0.04] border border-white/10 font-mono text-[15px] text-white uppercase" />
      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button type="submit" loading={busy} disabled={!normalized || key.length < 12}>Valider</Button>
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
  ctx.fillText('CARTE APPRENANT · INSITU', 64, 96);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 58px Inter, system-ui, sans-serif';
  let name = card.displayName;
  while (ctx.measureText(name).width > 560 && name.length > 3) name = name.slice(0, -2) + '…';
  ctx.fillText(name, 64, 200);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '500 24px Inter, system-ui, sans-serif';
  ctx.fillText('CODE', 64, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 72px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(card.code, 64, 380);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '400 24px Inter, system-ui, sans-serif';
  ctx.fillText('Scanne le QR code pour reprendre ta progression.', 64, 560);
  ctx.fillText(`Clé : ${formatSecret(card.secret)}`, 64, 600);

  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, cardUrl(card), { width: 360, margin: 2, errorCorrectionLevel: 'M' });
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(W - 64 - 380, 110, 380, 380, 28);
  ctx.fill();
  ctx.drawImage(qr, W - 64 - 370, 120, 360, 360);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG'))), 'image/png'));
}
