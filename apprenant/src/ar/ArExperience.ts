import * as THREE from 'three';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';
import type { ArContentRecord, TargetRecord } from '../lib/pb';
import { buildArContent } from './buildArContent';
import { i18n } from '../i18n';

export type TrackingState = 'idle' | 'searching' | 'found' | 'lost';

export interface ArExperienceOptions {
  container: HTMLElement;
  compiledTargetSrc: string;
  /** Image spots in anchor order (index i = target i of the .mind). null = spot no longer active. */
  targets: Array<TargetRecord | null>;
  contents: ArContentRecord[];
  onTrackingState: (state: TrackingState, label: string) => void;
  onTargetFound: (target: TargetRecord, isFirstTime: boolean) => void;
  onTargetLost: (target: TargetRecord) => void;
  onContentTap: (content: ArContentRecord) => void;
  onDebugSnapshot?: (snapshot: DebugSnapshot[]) => void;
  initialDiscovered: Set<string>;
}

export interface DebugSnapshot {
  targetName: string;
  lastUpdatedFramesAgo: number;
  tracked: boolean;
  attached: boolean;
  matrixChanged: boolean;
  pos: [number, number, number];
}

const LOST_AFTER_FRAMES = 4;
const MATRIX_EPSILON = 1e-5;

export class ArExperience {
  private mindar: MindARThree;
  private targets: TargetRecord[];
  /** MindAR target index for each entry of `targets`. */
  private anchorIndex: number[];
  private contents: ArContentRecord[];
  private opts: ArExperienceOptions;
  private discovered: Set<string>;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private onTapHandler: ((e: PointerEvent) => void) | null = null;

  private anchors: Array<{ group: THREE.Group; onTargetFound?: () => void; onTargetLost?: () => void; onTargetUpdate?: () => void }> = [];
  private childrenCache: THREE.Object3D[][] = [];
  private lastUpdated: number[] = [];
  private prevMatrix: Float32Array[] = [];
  private attachedFlag: boolean[] = [];
  private lastMatrixChanged: boolean[] = [];
  private currentFrame = 0;
  private wasAnyTracked = false;
  private debugEvery = 12; // emit snapshot ~5 times per second

  constructor(opts: ArExperienceOptions) {
    this.opts = opts;
    this.targets = [];
    this.anchorIndex = [];
    opts.targets.forEach((t, i) => {
      if (t) {
        this.targets.push(t);
        this.anchorIndex.push(i);
      }
    });
    this.contents = opts.contents;
    this.discovered = new Set(opts.initialDiscovered);

    this.mindar = new MindARThree({
      container: opts.container,
      imageTargetSrc: opts.compiledTargetSrc,
      // 2 = utile si l'apprenant cadre deux cibles à la fois (parcours rapproché).
      // Au-delà, le flicker entre cibles trop similaires devient problématique.
      // À ajuster côté design des cibles plutôt que d'augmenter ici.
      maxTrack: Math.min(2, Math.max(1, this.targets.length)),
      missTolerance: 2,
      uiLoading: 'no',
      uiScanning: 'no',
      uiError: 'no',
    });
  }

  get rendererCanvas(): HTMLCanvasElement {
    return this.mindar.renderer.domElement;
  }

  /** Camera feed (available once started) — also used for QR detection. */
  get video(): HTMLVideoElement | null {
    return this.mindar.video ?? null;
  }

  async start() {
    const { renderer, scene, camera } = this.mindar;

    for (let i = 0; i < this.targets.length; i++) {
      const target = this.targets[i];
      const anchor = this.mindar.addAnchor(this.anchorIndex[i]);
      this.anchors.push(anchor);
      this.childrenCache.push([]);
      this.lastUpdated.push(-Infinity);
      this.prevMatrix.push(new Float32Array(16));
      this.attachedFlag.push(false);
      this.lastMatrixChanged.push(false);
      anchor.group.visible = false;

      const contentForTarget = this.contents.filter((c) => c.target === target.id && c.isVisible);
      for (const content of contentForTarget) {
        try {
          const obj = await buildArContent(content);
          if (obj) this.childrenCache[i].push(obj); // not attached yet
        } catch (err) {
          console.warn('[AR] Failed to build content', content.id, err);
        }
      }

      const idx = i;
      anchor.onTargetFound = () => {
        // Hard reset every OTHER anchor before this one shows up. Defensive
        // against MindAR "stuck matrix" / stuck-rendering of previously found targets.
        this.hardResetOtherAnchors(idx);

        this.lastUpdated[idx] = this.currentFrame;
        const wasFirst = !this.discovered.has(target.id);
        this.discovered.add(target.id);
        this.opts.onTargetFound(target, wasFirst);
        console.log('[AR] onTargetFound', idx, target.name);
      };
      anchor.onTargetUpdate = () => {
        this.lastUpdated[idx] = this.currentFrame;
      };
      anchor.onTargetLost = () => {
        this.opts.onTargetLost(target);
        console.log('[AR] onTargetLost', idx, target.name);
      };
    }

    this.setupTapRaycasting();

    this.opts.onTrackingState('searching', i18n.t('scan.initializing'));
    await this.mindar.start();
    this.opts.onTrackingState('searching', i18n.t('scan.aimImage'));

    renderer.setAnimationLoop(() => {
      this.currentFrame++;
      let anyTracked = false;

      // Step 1: detect tracking per anchor (matrix-diff fallback + heartbeats from events)
      for (let i = 0; i < this.anchors.length; i++) {
        const a = this.anchors[i];
        const m = a.group.matrix.elements;
        const prev = this.prevMatrix[i];
        let matrixChanged = false;
        for (let k = 0; k < 16; k++) {
          if (Math.abs(m[k] - prev[k]) > MATRIX_EPSILON) { matrixChanged = true; break; }
        }
        if (matrixChanged) {
          for (let k = 0; k < 16; k++) prev[k] = m[k];
          this.lastUpdated[i] = this.currentFrame;
        }
        this.lastMatrixChanged[i] = matrixChanged;
      }

      // Step 2: apply visibility and attach/detach
      for (let i = 0; i < this.anchors.length; i++) {
        const a = this.anchors[i];
        const tracked = this.currentFrame - this.lastUpdated[i] <= LOST_AFTER_FRAMES;

        if (tracked && !this.attachedFlag[i]) {
          for (const c of this.childrenCache[i]) a.group.add(c);
          this.attachedFlag[i] = true;
          console.log('[AR] attach', i, this.targets[i].name);
        } else if (!tracked && this.attachedFlag[i]) {
          for (const c of this.childrenCache[i]) { a.group.remove(c); c.userData.onHide?.(); }
          this.attachedFlag[i] = false;
          console.log('[AR] detach', i, this.targets[i].name);
        }
        a.group.visible = tracked;
        if (tracked) anyTracked = true;
      }

      if (anyTracked && !this.wasAnyTracked) {
        this.opts.onTrackingState('found', i18n.t('scan.targetFound'));
      } else if (!anyTracked && this.wasAnyTracked) {
        this.opts.onTrackingState('lost', i18n.t('scan.targetLost'));
      }
      this.wasAnyTracked = anyTracked;

      // Debug snapshot for the overlay
      if (this.opts.onDebugSnapshot && this.currentFrame % this.debugEvery === 0) {
        const snap: DebugSnapshot[] = this.anchors.map((a, i) => ({
          targetName: this.targets[i].name,
          lastUpdatedFramesAgo: this.currentFrame - this.lastUpdated[i],
          tracked: this.currentFrame - this.lastUpdated[i] <= LOST_AFTER_FRAMES,
          attached: this.attachedFlag[i],
          matrixChanged: this.lastMatrixChanged[i],
          pos: [a.group.position.x, a.group.position.y, a.group.position.z],
        }));
        this.opts.onDebugSnapshot(snap);
      }

      renderer.render(scene, camera);
    });
  }

  stop() {
    for (const list of this.childrenCache) for (const c of list) c.userData.dispose?.();
    try { this.mindar.renderer.setAnimationLoop(null); } catch { /* ignore */ }
    try { this.mindar.stop(); } catch { /* ignore */ }
    if (this.onTapHandler) {
      this.mindar.renderer.domElement.removeEventListener('pointerdown', this.onTapHandler);
      this.onTapHandler = null;
    }
    // MindARThree.stop() only removes its <video>. Its WebGL canvas and CSS layer stay in the
    // container (which survives between scans): the last frame of this session — the previous
    // target's contents — would show under the next session, and a WebGL context would leak.
    try {
      this.mindar.renderer.dispose();
      this.mindar.renderer.forceContextLoss();
    } catch { /* ignore */ }
    this.mindar.renderer.domElement.remove();
    this.mindar.cssRenderer?.domElement.remove();
  }

  /**
   * Forcefully clean up every anchor other than `keepIdx`. Removes all children
   * (including any leftover not in our cache), resets local transforms, hides
   * the group, and forces our polling state to "lost". Done synchronously inside
   * the `onTargetFound` callback so the very next render frame sees a clean state.
   */
  private hardResetOtherAnchors(keepIdx: number) {
    for (let j = 0; j < this.anchors.length; j++) {
      if (j === keepIdx) continue;
      const g = this.anchors[j].group;
      // Detach everything (defensive: anything in the group that we might have missed)
      while (g.children.length > 0) {
        const child = g.children[g.children.length - 1];
        g.remove(child);
        child.userData.onHide?.();
      }
      g.matrix.identity();
      g.matrixWorld.identity();
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      g.scale.set(1, 1, 1);
      g.visible = false;
      this.attachedFlag[j] = false;
      this.lastUpdated[j] = -Infinity;
      // Reset matrix snapshot so the next matrix-diff check doesn't fire stale-true
      this.prevMatrix[j].fill(0);
    }
  }

  private setupTapRaycasting() {
    const canvas = this.mindar.renderer.domElement;
    const handler = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.mindar.camera);
      const hits = this.raycaster.intersectObjects(this.mindar.scene.children, true);
      for (const hit of hits) {
        if (!isVisibleInHierarchy(hit.object)) continue;
        // Contents that handle their own tap (e.g. a video playing on the target)
        const handler = findUserDataAncestor(hit.object, 'onTap') as (() => void) | null;
        if (handler) {
          handler();
          return;
        }
        const tagged = findUserDataAncestor(hit.object, 'contentId') as string | null;
        if (tagged) {
          const content = this.contents.find((c) => c.id === tagged);
          if (content) {
            this.opts.onContentTap(content);
            return;
          }
        }
      }
    };
    canvas.addEventListener('pointerdown', handler);
    this.onTapHandler = handler;
  }
}

function findUserDataAncestor(obj: THREE.Object3D | null, key: string): unknown {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.[key]) return cur.userData[key];
    cur = cur.parent;
  }
  return null;
}

function isVisibleInHierarchy(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}
