import type { RecordModel } from 'pocketbase';

/** A record of one of our collections. SDK ≥ 0.22 no longer types `created`/`updated` (plain autodate fields since PocketBase 0.23); all InSitu collections have both. */
export type PbRecord = RecordModel & { created: string; updated: string };

export type UserRecord = PbRecord & {
  email: string;
  name?: string;
  role?: 'admin' | 'editor' | '';
  avatar?: string;
  verified?: boolean;
  /** Identity applied to new quests (Paramètres). */
  defaultTheme?: string;
  defaultBrandColor?: string;
  defaultBrandName?: string;
  defaultLogo?: string;
  /** Interface language: fr | de | en, empty = browser language. */
  language?: string;
};

/** Personal media library item (Médias). */
export type LibraryRecord = PbRecord & {
  owner: string;
  title?: string;
  file: string;
};

export type ExperienceStatus = 'draft' | 'published' | 'archived';
export type NavigationMode = 'free' | 'sequential';

export type ExperienceRecord = PbRecord & {
  title: string;
  slug: string;
  description?: string;
  cover?: string;
  status: ExperienceStatus;
  navigationMode: NavigationMode;
  isPublic: boolean;
  publishedAt?: string;
  compiledTargets?: string;
  /** Target ids in the order they were compiled into compiledTargets (MindAR anchor index). */
  compiledTargetIds?: string[] | null;
  /** Learner-side template id (lib/themes.ts) + branding. */
  theme?: string;
  brandColor?: string;
  brandName?: string;
  logo?: string;
  createdBy: string;
};

export type TargetRecord = PbRecord & {
  experience: string;
  name: string;
  description?: string;
  /** 'image' (AR image target, default) or 'qr' (unlocked by scanning a printed QR code). */
  kind?: 'image' | 'qr' | '';
  sourceImage?: string;
  compiledTarget?: string;
  physicalWidthCm?: number;
  order?: number;
  isActive: boolean;
};

export type ArContentType = 'text' | 'image' | 'model3d' | 'embed' | 'info' | 'video' | 'audio' | 'document';

export type ArContentRecord = PbRecord & {
  experience: string;
  target: string;
  type: ArContentType;
  title?: string;
  body?: string;
  media?: string;
  model3d?: string;
  /** Any file (type "document"). */
  document?: string;
  embedUrl?: string;
  /** '' / 'scene' = shown on the spot; 'fiche' = item of the spot's collectible info sheet. */
  placement?: '' | 'scene' | 'fiche';
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  actionType?: 'none' | 'open_modal' | 'open_url' | 'next_step';
  actionValue?: string;
  order?: number;
  isVisible: boolean;
};

export interface QuizChoice {
  id: string;
  text: string;
  correct: boolean;
}

export interface QuizQuestion {
  id: string;
  text: string;
  multiple: boolean;
  explanation?: string;
  choices: QuizChoice[];
}

export type QuizRecord = PbRecord & {
  experience: string;
  target: string;
  title?: string;
  intro?: string;
  questions: QuizQuestion[] | null;
  passPercent?: number;
  /** Must be passed to complete the quest (otherwise: optional bonus). */
  required?: boolean;
  isActive: boolean;
};

export type QuizAttemptRecord = PbRecord & {
  quiz: string;
  experience: string;
  target: string;
  learner: string;
  learnerCode?: string;
  learnerName?: string;
  results: Array<{ questionId: string; correct: boolean }> | null;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
};

export type LearnerProgressRecord = PbRecord & {
  learner: string;
  experience: string;
  discovered: string[] | null;
  completedAt?: string;
  learnerCode?: string;
  learnerName?: string;
};
