import * as THREE from 'three';

/**
 * Tappable AR markers (video / audio / iframe / document / 3D) and the in-AR video plane.
 *
 * ⚠ Duplicated in editor/src/ar/markers.ts (WYSIWYG preview) — keep both copies in sync.
 */

export type MarkerIcon = 'play' | 'audio' | 'web' | 'cube' | 'doc';

/** 24×24 icon paths (same as the UI icons), drawn with Path2D. `fill` icons are filled, others stroked. */
const ICONS: Record<MarkerIcon, { paths: string[]; fill?: boolean }> = {
  play: { paths: ['M8 5v14l11-7z'], fill: true },
  audio: { paths: ['M11 5L6 9H2v6h4l5 4V5z', 'M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14'] },
  web: {
    paths: [
      'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z',
      'M2 12h20',
      'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
    ],
  },
  doc: {
    paths: [
      'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
      'M14 2v6h6',
      'M8 13h8',
      'M8 17h5',
    ],
  },
  cube: {
    paths: [
      'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
      'M3.27 6.96L12 12.01l8.73-5.05',
      'M12 22.08V12',
    ],
  },
};

const ACCENT = '#60a5fa';
const MARKER_WIDTH = 0.26; // AR units (target is 1 unit wide)

/** Round badge with an icon and an optional caption underneath. */
export function buildMarker(icon: MarkerIcon, caption?: string, accent = ACCENT): THREE.Mesh {
  const S = 256;
  const captionH = caption ? 84 : 0;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S + captionH;
  const ctx = canvas.getContext('2d')!;

  // Badge
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 104, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14,14,17,0.92)';
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.85;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Icon (24-unit viewBox scaled ×4.5, centered)
  const k = 4.5;
  ctx.save();
  ctx.translate(S / 2 - 12 * k, S / 2 - 12 * k);
  ctx.scale(k, k);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const def = ICONS[icon];
  for (const d of def.paths) {
    const p = new Path2D(d);
    if (def.fill) ctx.fill(p);
    else ctx.stroke(p);
  }
  ctx.restore();

  // Caption
  if (caption) {
    ctx.font = '600 34px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let text = caption;
    while (ctx.measureText(text).width > S - 8 && text.length > 1) text = text.slice(0, -2) + '…';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, S / 2, S + captionH / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, S / 2, S + captionH / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const h = MARKER_WIDTH * (canvas.height / canvas.width);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(MARKER_WIDTH, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  // Keep the badge (not the caption) centred on the content origin.
  mesh.geometry.translate(0, -(h - MARKER_WIDTH) / 2, 0);
  return mesh;
}

/** Wait for a media element's metadata, without hanging forever on a broken URL. */
function waitForMetadata(el: HTMLMediaElement, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve) => {
    if (el.readyState >= 1) return resolve();
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, timeoutMs);
    el.addEventListener('loadedmetadata', done, { once: true });
    el.addEventListener('error', done, { once: true });
  });
}

/**
 * Video file played *on the target* as a texture. Tap toggles play/pause (a user gesture,
 * so iOS lets it play with sound). Pauses automatically when the target is lost.
 */
export async function buildVideoPlane(src: string, caption?: string, preview = false): Promise<THREE.Object3D> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = preview ? 'auto' : 'metadata';
  video.muted = preview; // editor preview: silent first frame
  video.loop = true;
  video.src = src;
  await waitForMetadata(video);

  const aspect = video.videoWidth > 0 && video.videoHeight > 0 ? video.videoHeight / video.videoWidth : 9 / 16;
  const W = 0.8;
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(W, W * aspect),
    new THREE.MeshBasicMaterial({ map: tex, color: 0x18181b })
  );
  const overlay = buildMarker('play', caption);
  overlay.position.z = 0.002;
  group.add(screen, overlay);

  const showPaused = () => {
    overlay.visible = true;
    (screen.material as THREE.MeshBasicMaterial).color.set(0x52525b); // dim while paused
  };
  const showPlaying = () => {
    overlay.visible = false;
    (screen.material as THREE.MeshBasicMaterial).color.set(0xffffff);
  };

  group.userData.onTap = () => {
    if (video.paused) {
      video.play().then(showPlaying).catch(() => showPaused());
    } else {
      video.pause();
      showPaused();
    }
  };
  group.userData.onHide = () => {
    video.pause();
    showPaused();
  };
  group.userData.dispose = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    tex.dispose();
  };

  if (preview) video.currentTime = 0.1; // decode a first frame for the editor canvas
  showPaused();
  return group;
}
