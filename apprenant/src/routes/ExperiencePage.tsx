import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { isFicheItem, pb, pbFileUrl, type ArContentRecord, type ExperienceRecord, type TargetRecord } from '../lib/pb';
import { isQuestComplete, loadProgress, markDiscovered, resetProgress, stampCompletion, targetHues } from '../lib/progress';
import { capturePolaroid, dropPolaroids, loadPolaroid, savePolaroid } from '../lib/polaroid';
import { imageSpotsInAnchorOrder, parseScan, spotKind } from '../lib/spots';
import { startQrScan } from '../lib/qrScan';
import { pullProgress, pushProgress, resetServerProgress } from '../lib/progressSync';
import { LearnerChip } from '../ui/LearnerChip';
import { LanguageSelect } from '../ui/LanguageSelect';
import { QuizPanel } from '../ui/QuizPanel';
import { fetchQuestQuizzes, type QuestQuizInfo } from '../lib/quiz';
import { resolveTheme, themeFontsHref, type ResolvedTheme } from '../lib/themes';
import type { ArExperience, DebugSnapshot, TrackingState } from '../ar/ArExperience';
import { Button, IconButton, Spinner } from '../ui';
import { ContentOverlay, hasOverlay } from '../ui/MediaOverlays';
import { SpotSheet } from '../ui/SpotSheet';
import { QrCamera } from '../ui/QrCamera';
import { cameraErrorText } from '../lib/errors';

type Phase = 'loading' | 'error' | 'landing' | 'starting' | 'scan';
/** 'ar' = MindAR image tracking (+ QR read from its camera feed); 'qr' = plain camera, QR only. */
type ScanMode = 'ar' | 'qr';

// Three.js + MindAR engine, loaded on demand (prefetched as soon as the landing screen shows).
let arEngine: Promise<typeof import('../ar/ArExperience')> | null = null;
function loadArEngine() {
  if (!arEngine) {
    arEngine = import('../ar/ArExperience');
    arEngine.catch(() => { arEngine = null; }); // allow retry after a network failure
  }
  return arEngine;
}

interface LoadedData {
  experience: ExperienceRecord;
  /** All active spots (image + QR), in display order. */
  targets: TargetRecord[];
  contents: ArContentRecord[];
}

interface Toast {
  tone: 'success' | 'info' | 'warn';
  title: string;
  text?: string;
  action?: { label: string; to: string };
}

export default function ExperiencePage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const debugMode = searchParams.get('debug') === '1';
  const [phase, setPhase] = useState<Phase>('loading');
  const [scanMode, setScanMode] = useState<ScanMode>('ar');
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LoadedData | null>(null);
  const [discovered, setDiscovered] = useState<Set<string>>(new Set());
  // The 'idle' label ("Prêt") is translated at render time, in ArOverlay.
  const [tracking, setTracking] = useState<{ state: TrackingState; label: string }>({ state: 'idle', label: '' });
  const [toast, setToast] = useState<Toast | null>(null);
  const [overlay, setOverlay] = useState<ArContentRecord | null>(null);
  const [sheetSpot, setSheetSpot] = useState<TargetRecord | null>(null);
  /** A collected info sheet opened from "Mes fiches" (fiche items only). */
  const [ficheSpot, setFicheSpot] = useState<TargetRecord | null>(null);
  const [foundSpot, setFoundSpot] = useState<TargetRecord | null>(null);
  const [debugSnap, setDebugSnap] = useState<DebugSnapshot[]>([]);
  /** Spots with a quiz → question count + required flag (null until fetched). */
  const [quizSpots, setQuizSpots] = useState<Record<string, QuestQuizInfo> | null>(null);
  /** Bumped when local progress changes outside `discovered` (quiz results) to refresh the grid. */
  const [progressVersion, setProgressVersion] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const arRef = useRef<ArExperience | null>(null);
  const toastTimer = useRef<number>();
  // The camera keeps seeing the QR code after its sheet is closed: don't reopen it right away.
  const lastClosedSpot = useRef<{ id: string; at: number }>({ id: '', at: 0 });
  // Read from callbacks registered once (AR engine, QR loop) — keep them current.
  const live = useRef({ data, sheetOpen: false, overlayOpen: false });
  live.current = { data, sheetOpen: !!sheetSpot || !!ficheSpot, overlayOpen: !!overlay };

  const imageSpots = useMemo(
    () => (data ? imageSpotsInAnchorOrder(data.targets, data.experience.compiledTargetIds) : []),
    [data]
  );
  const canRunAr = !!data?.experience.compiledTargets && imageSpots.some(Boolean);
  const spotIds = useMemo(() => data?.targets.map((t) => t.id) ?? [], [data]);
  /** Spots that hand out an info sheet ("fiche") on discovery → number of items. */
  const ficheCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of data?.contents ?? []) if (isFicheItem(c)) counts[c.target] = (counts[c.target] ?? 0) + 1;
    return counts;
  }, [data]);
  /** Spots whose quiz must be passed to complete the quest (optional quizzes don't count). */
  const requiredQuizSpots = useMemo(
    () => Object.entries(quizSpots ?? {}).filter(([id, q]) => q.required && spotIds.includes(id)).map(([id]) => id),
    [quizSpots, spotIds]
  );
  const theme = useMemo(() => resolveTheme(data?.experience.theme, data?.experience.brandColor), [data]);
  useThemeChrome(theme, data?.experience.title);

  const showToast = useCallback((t: Toast, ms = 2600) => {
    window.clearTimeout(toastTimer.current);
    setToast(t);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // Load experience by slug
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    (async () => {
      setPhase('loading');
      setError(null);
      try {
        const exp = await pb.collection('experiences').getFirstListItem<ExperienceRecord>(
          pb.filter('slug = {:slug} && status = "published" && isPublic = true', { slug })
        );
        const [targetsList, contentsList] = await Promise.all([
          pb.collection('targets').getList<TargetRecord>(1, 200, {
            filter: pb.filter('experience = {:id} && isActive = true', { id: exp.id }),
            sort: 'order,created',
          }),
          pb.collection('ar_contents').getList<ArContentRecord>(1, 500, {
            filter: pb.filter('experience = {:id} && isVisible = true', { id: exp.id }),
            sort: 'order,created',
          }),
        ]);

        if (cancelled) return;
        const loaded = { experience: exp, targets: targetsList.items, contents: contentsList.items };
        setData(loaded);
        setDiscovered(new Set(loadProgress(slug).discovered));
        setPhase('landing');
        // Card on this device → merge its server-side progress (restored on another phone…)
        pullProgress(exp.id, slug)
          .then((merged) => { if (merged && !cancelled) setDiscovered(new Set(merged.discovered)); })
          .catch(() => { /* offline: local progress only */ });
        fetchQuestQuizzes(exp.id)
          .then((q) => { if (!cancelled) setQuizSpots(q); })
          .catch(() => { if (!cancelled) setQuizSpots({}); /* no quiz info: badges hidden */ });
        // Warm up the AR engine while the user reads the landing screen (only if AR is used).
        if (exp.compiledTargets && targetsList.items.some((t) => spotKind(t) === 'image')) {
          loadArEngine().catch(() => { /* surfaced again on startScan */ });
        }
      } catch (err) {
        if (cancelled) return;
        const status = (err as { status?: number })?.status;
        // PocketBase messages are English-only → translated text instead.
        setError(status === 404 ? t('quest.notFound') : t('quest.loadError'));
        setPhase('error');
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  /** Record a discovery (once) and give feedback. QR spots open their sheet directly. */
  const unlockSpot = useCallback((spot: TargetRecord, via: 'ar' | 'qr') => {
    const current = live.current.data;
    if (!slug || !current) return;
    const progress = loadProgress(slug);
    const firstTime = !progress.discovered.includes(spot.id);
    if (firstTime) {
      const next = markDiscovered(slug, spot.id);
      setDiscovered(new Set(next.discovered));
      // Creates the learner card on the first discovery, then keeps the server copy in sync.
      pushProgress(current.experience.id, slug).catch((err) => console.warn('[progress] sync failed', err));
    }
    const hasFiche = current.contents.some((c) => c.target === spot.id && isFicheItem(c));
    if (via === 'qr') setSheetSpot(spot);
    if (firstTime && hasFiche) {
      showToast({ tone: 'success', title: t('fiche.collected'), text: spot.name });
    } else if (firstTime && via === 'ar') {
      showToast({ tone: 'success', title: t('toast.newDiscovery'), text: spot.name });
    }
  }, [slug, showToast, t]);

  // Quest completion = every spot discovered + every required quiz passed. Stamped once, when
  // the quiz info is known (otherwise a required quiz could be skipped by a fast learner).
  useEffect(() => {
    if (!slug || !data || quizSpots === null) return;
    if (stampCompletion(slug, spotIds, requiredQuizSpots)) {
      showToast({ tone: 'success', title: t('toast.questComplete'), text: t('toast.questCompleteText') }, 4000);
      pushProgress(data.experience.id, slug).catch((err) => console.warn('[progress] sync failed', err));
    }
  }, [slug, data, quizSpots, spotIds, requiredQuizSpots, discovered, progressVersion, showToast, t]);

  // Deep link from a printed QR scanned with the phone's own camera: /e/<slug>?spot=<id>
  useEffect(() => {
    if (!data) return;
    const spotId = searchParams.get('spot');
    if (!spotId) return;
    const spot = data.targets.find((t) => t.id === spotId);
    const next = new URLSearchParams(searchParams);
    next.delete('spot');
    setSearchParams(next, { replace: true });
    if (spot) unlockSpot(spot, 'qr');
    else showToast({ tone: 'warn', title: t('toast.spotNotFound'), text: t('toast.spotNotFoundText') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Link from the learner card's "Mes fiches": /e/<slug>?fiche=<spotId> — opens an already
  // collected sheet, never unlocks a spot.
  useEffect(() => {
    if (!data || !slug) return;
    const spotId = searchParams.get('fiche');
    if (!spotId) return;
    const next = new URLSearchParams(searchParams);
    next.delete('fiche');
    setSearchParams(next, { replace: true });
    const spot = data.targets.find((t) => t.id === spotId);
    if (spot && loadProgress(slug).discovered.includes(spot.id)) setFicheSpot(spot);
    else showToast({ tone: 'info', title: t('fiche.notCollectedTitle'), text: t('fiche.notCollectedText') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  /** A QR code was read by the in-app scanner (AR or QR mode). */
  const handleScan = useCallback(async (text: string) => {
    const current = live.current;
    if (!current.data || current.sheetOpen || current.overlayOpen) return;
    const { experience, targets } = current.data;
    const result = parseScan(text);

    if (result?.kind === 'spot') {
      const spot = targets.find((t) => t.id === result.spotId);
      const recentlyClosed = lastClosedSpot.current.id === result.spotId && Date.now() - lastClosedSpot.current.at < 8000;
      if (spot && recentlyClosed) return;
      if (spot) return unlockSpot(spot, 'qr');
      // Maybe a spot of another quest
      try {
        const other = await pb.collection('targets').getOne<TargetRecord>(result.spotId);
        if (other.experience !== experience.id) {
          return showToast({ tone: 'info', title: t('toast.otherQuest'), text: t('toast.otherQuestSpotText'), action: { label: t('common.open'), to: `/s/${other.id}` } }, 5000);
        }
      } catch { /* not found / not public */ }
      return showToast({ tone: 'warn', title: t('toast.spotInactive'), text: t('toast.spotInactiveText') });
    }
    if (result?.kind === 'quest') {
      if (result.questId === experience.id || result.slug === experience.slug) {
        return showToast({ tone: 'info', title: t('toast.alreadyInQuest') });
      }
      const to = result.questId ? `/q/${result.questId}` : `/e/${encodeURIComponent(result.slug!)}`;
      return showToast({ tone: 'info', title: t('toast.otherQuest'), text: t('toast.otherQuestText'), action: { label: t('common.open'), to } }, 5000);
    }
    showToast({ tone: 'warn', title: t('toast.unknownQr'), text: t('toast.unknownQrText') });
  }, [unlockSpot, showToast, t]);

  // Start the camera
  async function startScan() {
    if (!data || !containerRef.current || !slug) return;
    const { experience, contents } = data;

    if (!canRunAr) {
      // No AR image spots → camera for QR codes only.
      setScanMode('qr');
      setTracking({ state: 'searching', label: t('scan.aimQr') });
      setPhase('starting');
      return; // <QrCamera> mounts and reports readiness / errors
    }

    setScanMode('ar');
    setPhase('starting');
    try {
      const compiledUrl = pbFileUrl(experience, experience.compiledTargets!);
      const { ArExperience } = await loadArEngine();
      if (!containerRef.current) return;

      const ar = new ArExperience({
        container: containerRef.current,
        compiledTargetSrc: compiledUrl,
        targets: imageSpots,
        contents: contents.filter((c) => !isFicheItem(c)),
        initialDiscovered: discovered,
        onTrackingState: (state, label) => {
          setTracking({ state, label: state === 'searching' ? t('scan.aimImageOrQr') : label });
          if (state === 'lost') setFoundSpot(null);
        },
        onTargetFound: async (target, isFirstTime) => {
          setFoundSpot(target);
          unlockSpot(target, 'ar');
          if (isFirstTime && containerRef.current && arRef.current) {
            // Polaroid souvenir for this spot
            const dataUrl = await capturePolaroid(containerRef.current, arRef.current.rendererCanvas);
            if (dataUrl) savePolaroid(slug, target.id, dataUrl);
          }
        },
        onTargetLost: () => { /* handled through tracking state */ },
        onContentTap: (content) => {
          if (hasOverlay(content)) setOverlay(content);
        },
        onDebugSnapshot: debugMode ? (snap) => setDebugSnap(snap) : undefined,
      });

      arRef.current = ar;
      await ar.start();
      setPhase('scan');
    } catch (err) {
      console.error(err);
      setError(cameraErrorText(err, t('scan.cameraStartFailed')));
      setPhase('error');
    }
  }

  // In AR mode, also read QR codes from MindAR's camera feed.
  useEffect(() => {
    if (phase !== 'scan' || scanMode !== 'ar') return;
    return startQrScan(() => arRef.current?.video ?? null, (text) => { void handleScan(text); }, { intervalMs: 500 });
  }, [phase, scanMode, handleScan]);

  // Cleanup
  useEffect(() => {
    return () => {
      arRef.current?.stop();
      window.clearTimeout(toastTimer.current);
    };
  }, []);

  function backToLanding() {
    arRef.current?.stop();
    arRef.current = null;
    setFoundSpot(null);
    setPhase('landing');
  }

  function handleReset() {
    if (!slug) return;
    if (!confirm(t('quest.resetConfirm'))) return;
    resetProgress(slug);
    dropPolaroids(slug);
    setDiscovered(new Set());
    if (data) resetServerProgress(data.experience.id).catch(() => { /* offline */ });
  }

  const cameraOn = phase === 'scan' || phase === 'starting';

  // ─── Render by phase ────────────────────────────────────────
  return (
    <div className="relative h-full w-full overflow-hidden bg-base text-zinc-100 font-sans" style={theme.vars as React.CSSProperties}
         data-theme={theme.def.id} data-display-font={theme.def.displayFont ? '' : undefined} data-testid="quest-root">
      {/* AR canvas mount point — kept mounted across phases, transparent until AR runs */}
      <div ref={containerRef} className={`ar-container ${cameraOn && scanMode === 'ar' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} />

      {cameraOn && scanMode === 'qr' && (
        <QrCamera
          onCode={(text) => { void handleScan(text); }}
          onReady={() => setPhase('scan')}
          onError={(err) => {
            setError(cameraErrorText(err, t('scan.cameraAccessFailed')));
            setPhase('error');
          }}
        />
      )}

      {phase === 'loading' && <LoadingView />}
      {phase === 'error' && <ErrorView message={error || ''} />}
      {phase === 'landing' && data && (
        <LandingView
          slug={slug || ''}
          experience={data.experience}
          targets={data.targets}
          discovered={discovered}
          completed={isQuestComplete(loadProgress(slug || ''), spotIds, requiredQuizSpots)}
          onStart={startScan}
          onReset={handleReset}
          onOpenSpot={setSheetSpot}
          onOpenFiche={setFicheSpot}
          ficheCounts={ficheCounts}
          flat={!!theme.def.flat}
          quizSpots={quizSpots ?? {}}
        />
      )}
      {phase === 'starting' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-base z-30">
          <Spinner className="w-8 h-8 text-blue-400" />
          <p className="mt-4 text-[13px] text-zinc-400">{t('scan.starting')}</p>
        </div>
      )}
      {cameraOn && data && (
        <ArOverlay
          targets={data.targets}
          discovered={discovered}
          tracking={tracking}
          foundSpot={scanMode === 'ar' ? foundSpot : null}
          onOpenSpot={setSheetSpot}
          onBack={backToLanding}
        />
      )}
      {toast && (
        <ToastView toast={toast} onAction={(to) => { setToast(null); backToLanding(); navigate(to); }} />
      )}
      {sheetSpot && data && (
        <SpotSheet
          spot={sheetSpot}
          contents={data.contents}
          onClose={() => {
            lastClosedSpot.current = { id: sheetSpot.id, at: Date.now() };
            setSheetSpot(null);
          }}
          onExpand={(c) => setOverlay(c)}
          footer={slug ? <QuizPanel key={sheetSpot.id} spotId={sheetSpot.id} slug={slug} onResult={() => setProgressVersion((v) => v + 1)} /> : null}
        />
      )}
      {ficheSpot && data && (
        <SpotSheet spot={ficheSpot} contents={data.contents} mode="fiche" onClose={() => setFicheSpot(null)} onExpand={(c) => setOverlay(c)} />
      )}
      {overlay && <ContentOverlay content={overlay} onClose={() => setOverlay(null)} />}
      {debugMode && cameraOn && scanMode === 'ar' && (
        <DebugOverlay snap={debugSnap} />
      )}
    </div>
  );
}

/** Page title, browser chrome colour and web font of the quest's template. */
function useThemeChrome(theme: ResolvedTheme, title?: string) {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previous = meta?.content;
    if (meta) meta.content = `rgb(${theme.vars['--t-bg']})`;
    const previousTitle = document.title;
    if (title) document.title = title;
    const fonts = themeFontsHref(theme.def);
    if (fonts && !document.querySelector(`link[data-theme-fonts="${theme.def.id}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = fonts;
      link.dataset.themeFonts = theme.def.id;
      document.head.appendChild(link);
    }
    return () => {
      if (meta && previous) meta.content = previous;
      document.title = previousTitle;
    };
  }, [theme, title]);
}

function ToastView({ toast, onAction }: { toast: Toast; onAction: (to: string) => void }) {
  // Always dark: the toast may sit over the camera feed, whatever the quest's theme.
  const tones = {
    success: 'bg-emerald-950/85 border-emerald-500/40 text-emerald-300',
    info: 'bg-slate-950/85 border-blue-500/40 text-blue-300',
    warn: 'bg-amber-950/85 border-amber-500/40 text-amber-300',
  };
  return (
    <div role="status" data-testid="toast"
         className={`theme-dark absolute top-24 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,360px)] px-4 py-3 rounded-2xl backdrop-blur-md border animate-unlock ${tones[toast.tone]}`}>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-wider font-medium">{toast.title}</p>
          {toast.text && <p className="text-[13px] font-semibold text-white mt-0.5">{toast.text}</p>}
        </div>
        {toast.action && (
          <button onClick={() => onAction(toast.action!.to)}
                  className="h-8 px-3 rounded-full bg-white/10 border border-white/15 text-[12px] text-white font-medium shrink-0">
            {toast.action.label}
          </button>
        )}
      </div>
    </div>
  );
}

function DebugOverlay({ snap }: { snap: DebugSnapshot[] }) {
  return (
    <div className="theme-dark absolute top-20 left-2 right-2 z-50 pointer-events-none">
      <div className="rounded-lg bg-black/85 border border-white/15 backdrop-blur-md p-2 font-mono text-[10px] leading-tight max-h-[40vh] overflow-y-auto pointer-events-auto">
        <div className="text-zinc-400 mb-1 uppercase tracking-wider">debug · {snap.length} target{snap.length > 1 ? 's' : ''}</div>
        {snap.map((s, i) => (
          <div key={i} className={`flex items-center gap-1.5 ${s.tracked ? 'text-emerald-300' : 'text-zinc-500'}`}>
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.tracked ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
            <span className="truncate flex-1">{i}·{s.targetName}</span>
            <span>Δ{s.lastUpdatedFramesAgo}f</span>
            <span>{s.attached ? '+' : '-'}</span>
            <span>{s.matrixChanged ? 'M' : '·'}</span>
            <span className="text-zinc-500">{s.pos.map(v => v.toFixed(1)).join(',')}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── LoadingView ──────────────────────────────────────────────
function LoadingView() {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-base z-30">
      <Spinner className="w-7 h-7 text-blue-400" />
      <p className="mt-3 text-[13px] text-zinc-500">{t('quest.loading')}</p>
    </div>
  );
}

// ─── ErrorView ────────────────────────────────────────────────
function ErrorView({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-base z-30 p-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center">
        <svg viewBox="0 0 24 24" className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>
      <p className="mt-4 text-[16px] font-semibold">{t('quest.unavailable')}</p>
      <p className="mt-2 max-w-sm text-[13px] text-zinc-400">{message}</p>
    </div>
  );
}

// ─── LandingView ──────────────────────────────────────────────
function LandingView({
  slug,
  experience,
  targets,
  discovered,
  completed,
  onStart,
  onReset,
  onOpenSpot,
  onOpenFiche,
  ficheCounts,
  flat,
  quizSpots,
}: {
  flat: boolean;
  onOpenFiche: (spot: TargetRecord) => void;
  ficheCounts: Record<string, number>;
  quizSpots: Record<string, QuestQuizInfo>;
  slug: string;
  experience: ExperienceRecord;
  targets: TargetRecord[];
  discovered: Set<string>;
  completed: boolean;
  onStart: () => void;
  onReset: () => void;
  onOpenSpot: (spot: TargetRecord) => void;
}) {
  const { t } = useTranslation();
  const count = discovered.size;
  const total = targets.length;
  const pct = total > 0 ? (count / total) * 100 : 0;
  const quizResults = loadProgress(slug).quizzes ?? {};
  const quizIds = Object.keys(quizSpots).filter((id) => targets.some((t) => t.id === id));
  const requiredIds = quizIds.filter((id) => quizSpots[id].required);
  const optionalIds = quizIds.filter((id) => !quizSpots[id].required);
  const passedOf = (ids: string[]) => ids.filter((id) => quizResults[id]?.passed).length;

  return (
    <div className="absolute inset-0 z-20 flex flex-col" style={{ background: flat ? 'rgb(var(--t-bg))' : 'radial-gradient(circle at 50% 25%, rgb(var(--t-accent) / 0.20), transparent 55%), radial-gradient(circle at 50% 90%, rgba(16,185,129,0.10), transparent 50%), rgb(var(--t-bg))' }}>
      <header className="pt-12 px-6 pb-4 flex items-center justify-between" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 48px)' }}>
        {experience.logo || experience.brandName ? (
          <div className="flex items-center gap-2 min-w-0" data-testid="quest-brand">
            {experience.logo && (
              <img src={pbFileUrl(experience, experience.logo)} alt={experience.brandName || t('quest.logoAlt')} className="h-8 max-w-[120px] object-contain" />
            )}
            {experience.brandName && <span className="text-[13px] font-semibold text-zinc-200 truncate">{experience.brandName}</span>}
          </div>
        ) : (
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium px-2.5 h-6 inline-flex items-center rounded-full border border-white/10 bg-white/[0.04]">In Situ AR</span>
        )}
        <div className="flex items-center gap-3">
          {count > 0 && (
            <button
              onClick={onReset}
              className="text-[11px] text-zinc-500 hover:text-zinc-300 underline-offset-2 hover:underline"
            >
              {t('quest.reset')}
            </button>
          )}
          <LanguageSelect />
          <LearnerChip />
        </div>
      </header>

      <div className="px-6 flex-1 overflow-y-auto scrollbar-thin pb-32">
        <h1 className="heading-tighter text-[34px] leading-[1.05] font-semibold max-w-md">
          {experience.title}
        </h1>
        {experience.description && (
          <p className="mt-3 text-[14px] text-zinc-400 max-w-md leading-relaxed">{experience.description}</p>
        )}

        <div className="mt-8">
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold heading-tight">{count}</span>
              <span className="text-zinc-500 text-2xl font-medium">/ {total}</span>
              <span className="ml-2 text-[11px] text-zinc-500">{t('quest.discovered', { count })}</span>
            </div>
            {completed && (
              <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
                <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                {t('quest.completed')}
              </span>
            )}
          </div>
          <div className="mt-3 h-[3px] rounded-full bg-white/[0.06] overflow-hidden">
            <div className={`h-full transition-all duration-500 ${flat ? 'bg-blue-500' : 'bg-gradient-to-r from-blue-500 to-emerald-500'}`} style={{ width: `${pct}%` }} />
          </div>
          {quizIds.length > 0 && (
            <p className="mt-2 text-[11px] text-zinc-500" data-testid="quiz-summary">
              {requiredIds.length > 0 && (
                <>{t('quest.quizRequired')} <span className="text-zinc-300 font-medium">{passedOf(requiredIds)} / {requiredIds.length}</span></>
              )}
              {requiredIds.length > 0 && optionalIds.length > 0 && <span className="mx-1.5">·</span>}
              {optionalIds.length > 0 && (
                <>{t('quest.quizBonus')} <span className="text-zinc-300 font-medium">{passedOf(optionalIds)} / {optionalIds.length}</span></>
              )}
            </p>
          )}
        </div>

        {total === 0 && (
          <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
            <p className="text-[13px] text-zinc-400">{t('quest.noSpots')}</p>
          </div>
        )}

        {total > 0 && (
          <div className="mt-7 grid grid-cols-3 gap-3">
            {targets.map((spot) => (
              <Slot key={spot.id} target={spot} slug={slug} unlocked={discovered.has(spot.id)} onOpen={() => onOpenSpot(spot)} flat={flat}
                    quiz={quizSpots[spot.id] ? { required: quizSpots[spot.id].required, passed: !!quizResults[spot.id]?.passed } : null} />
            ))}
          </div>
        )}

        <FicheCollection targets={targets} discovered={discovered} counts={ficheCounts} onOpen={onOpenFiche} />
      </div>

      <div className="absolute bottom-0 left-0 right-0 p-6 pt-12 z-30 bg-gradient-to-t from-base via-base/95 to-transparent" style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 24px)' }}>
        <Button onClick={onStart} className="w-full">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="8" y="8" width="8" height="8" rx="1"/>
          </svg>
          {count > 0 && count < total ? t('quest.continueScan') : count >= total && total > 0 ? t('quest.rescan') : t('quest.scan')}
        </Button>
      </div>
    </div>
  );
}

/** The learner's collection of info sheets: collected ones open, the others stay anonymous. */
function FicheCollection({ targets, discovered, counts, onOpen }: {
  targets: TargetRecord[]; discovered: Set<string>; counts: Record<string, number>; onOpen: (spot: TargetRecord) => void;
}) {
  const { t } = useTranslation();
  const withFiche = targets.filter((spot) => counts[spot.id]);
  if (withFiche.length === 0) return null;
  const collected = withFiche.filter((spot) => discovered.has(spot.id));
  return (
    <section className="mt-8" data-testid="fiche-collection" aria-label={t('fiche.myFiches')}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold heading-tight text-zinc-100">{t('fiche.myFiches')}</h2>
        <span className="text-[11px] text-zinc-500">{t('fiche.collectedCount', { count: collected.length, total: withFiche.length })}</span>
      </div>
      <ul className="mt-3 space-y-2">
        {withFiche.map((spot) => discovered.has(spot.id) ? (
          <li key={spot.id}>
            <button onClick={() => onOpen(spot)} aria-label={t('fiche.openCollected', { name: spot.name })}
                    className="w-full flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left active:scale-[0.99] transition-transform">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M8 13h8M8 17h5" />
                </svg>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-semibold text-white truncate">{spot.name}</span>
                <span className="block text-[11px] text-zinc-500">{t('fiche.items', { count: counts[spot.id] })}</span>
              </span>
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-zinc-500 shrink-0" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          </li>
        ) : (
          <li key={spot.id} className="flex items-center gap-3 rounded-2xl border border-dashed border-white/10 px-3 py-2.5" aria-label={t('fiche.toDiscover')}>
            <span className="w-9 h-9 rounded-xl bg-white/[0.04] flex items-center justify-center text-zinc-600 shrink-0">
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            </span>
            <span className="text-[12px] text-zinc-500">{t('fiche.toDiscover')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Slot({ slug, target, unlocked, onOpen, quiz, flat }: {
  slug: string; target: TargetRecord; unlocked: boolean; onOpen: () => void; quiz: { required: boolean; passed: boolean } | null;
  /** Flat templates: plain tiles instead of gradients. */
  flat: boolean;
}) {
  const { t } = useTranslation();
  const isQr = spotKind(target) === 'qr';
  if (unlocked) {
    const polaroid = loadPolaroid(slug, target.id);
    const thumb = polaroid || (target.sourceImage ? pbFileUrl(target, target.sourceImage, { thumb: '200x200' }) : '');
    return (
      <button
        onClick={onOpen}
        aria-label={t('quest.slot.open', { name: target.name })}
        className="theme-dark relative aspect-square rounded-2xl overflow-hidden text-left shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.10),0_1px_2px_rgba(0,0,0,0.4),0_8px_24px_rgba(0,0,0,0.35)] animate-unlock active:scale-[0.97] transition-transform"
      >
        {thumb ? (
          <img src={thumb} alt={target.name} className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <div className={`absolute inset-0 flex items-center justify-center ${flat ? 'bg-blue-500' : 'bg-gradient-to-br from-blue-500/25 to-emerald-500/20'}`}>
            <QrGlyph className="w-9 h-9 text-white/70" />
          </div>
        )}
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.45) 100%)' }} />
        <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/85 to-transparent">
          <div className="text-[10px] font-medium text-white truncate">{target.name}</div>
        </div>
        <div className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500/95 flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="w-2.5 h-2.5 text-black" fill="none" stroke="currentColor" strokeWidth="3.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        {quiz ? (
          <div data-testid="slot-quiz" className={`absolute top-1.5 left-1.5 text-[8px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded-full backdrop-blur-sm border ${
            quiz.passed ? 'bg-emerald-500/30 border-emerald-400/40 text-emerald-200'
              : quiz.required ? 'bg-blue-500/30 border-blue-400/40 text-blue-100' : 'bg-black/35 border-white/15 text-white/75'
          }`}>
            {quiz.required ? t('quest.slot.quiz') : t('quest.slot.bonus')}{quiz.passed ? ' ✓' : ''}
          </div>
        ) : polaroid && (
          <div className="absolute top-1.5 left-1.5 text-[8px] uppercase tracking-wider text-white/60 font-medium px-1.5 py-0.5 rounded-full bg-black/30 backdrop-blur-sm border border-white/10">
            {t('quest.slot.souvenir')}
          </div>
        )}
      </button>
    );
  }
  if (flat) {
    return (
      <div className="relative aspect-square rounded-2xl bg-elevated flex items-center justify-center text-zinc-600"
           aria-label={isQr ? t('quest.slot.lockedQr') : t('quest.slot.lockedAr')}>
        {isQr ? <QrGlyph className="w-5 h-5" /> : (
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        )}
      </div>
    );
  }
  const h = targetHues(target.id);
  return (
    <div
      className="theme-dark relative aspect-square rounded-2xl slot-locked"
      style={{ ['--h1' as string]: h.h1, ['--h2' as string]: h.h2, ['--h3' as string]: h.h3, ['--rot' as string]: `${h.rot}deg` }}
      aria-label={isQr ? t('quest.slot.lockedQr') : t('quest.slot.lockedAr')}
    >
      <div className="absolute inset-0 flex items-center justify-center">
        {isQr ? (
          <QrGlyph className="w-5 h-5 text-white/20" />
        ) : (
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-white/15" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        )}
      </div>
    </div>
  );
}

function QrGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h3v3" />
    </svg>
  );
}

// ─── ArOverlay ────────────────────────────────────────────────
function ArOverlay({
  targets,
  discovered,
  tracking,
  foundSpot,
  onOpenSpot,
  onBack,
}: {
  targets: TargetRecord[];
  discovered: Set<string>;
  tracking: { state: TrackingState; label: string };
  foundSpot: TargetRecord | null;
  onOpenSpot: (spot: TargetRecord) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const count = discovered.size;
  const total = targets.length;

  const dotClass =
    tracking.state === 'found' ? 'bg-emerald-500 animate-dot-pulse' :
    tracking.state === 'searching' ? 'bg-amber-400' :
    tracking.state === 'lost' ? 'bg-red-400' :
    'bg-zinc-400';

  return (
    <div className="theme-dark absolute inset-0 z-20 pointer-events-none">
      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 px-5 z-30 pointer-events-auto" style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 48px)' }}>
        <div className="flex items-center justify-between">
          <IconButton onClick={onBack} aria-label={t('common.back')}>
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          </IconButton>

          <div className="px-3 h-9 rounded-full bg-black/40 backdrop-blur-md border border-white/10 flex items-center gap-2">
            <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
            <span className="text-[12px] font-medium text-white">{count} / {total}</span>
          </div>

          <IconButton onClick={() => alert(t('scan.helpText'))} aria-label={t('scan.help')}>
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><circle cx="12" cy="17" r="0.5" fill="currentColor"/></svg>
          </IconButton>
        </div>
      </div>

      {/* Viewfinder when nothing tracked */}
      {tracking.state !== 'found' && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[60vmin] max-w-[280px] aspect-square animate-vf-pulse">
          <span className="vf vf-tl"></span>
          <span className="vf vf-tr"></span>
          <span className="vf vf-bl"></span>
          <span className="vf vf-br"></span>
        </div>
      )}

      {/* Hint */}
      <p className="absolute left-0 right-0 text-center text-white/90 text-[14px] font-medium drop-shadow-[0_1px_8px_rgba(0,0,0,0.7)]"
         style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 32px)' }}>
        {tracking.state === 'idle' ? t('scan.ready') : tracking.label}
      </p>

      {/* Spot currently tracked in AR → its 2D sheet */}
      {foundSpot && (
        <div className="absolute left-0 right-0 flex justify-center pointer-events-auto" style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 72px)' }}>
          <button onClick={() => onOpenSpot(foundSpot)}
                  className="h-10 px-4 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[13px] text-white font-medium flex items-center gap-2 active:scale-95">
            {t('scan.viewSheet')} · <span className="max-w-[45vw] truncate">{foundSpot.name}</span>
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        </div>
      )}
    </div>
  );
}
