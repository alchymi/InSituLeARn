import { documentInfo } from '../lib/media';
import type { MediaItem } from '../lib/mediaLibrary';

/** Preview tile of a media item: image, first video frame, or an icon with the file type. */
export function MediaThumb({ media, className = '' }: { media: MediaItem; className?: string }) {
  if (media.kind === 'image') {
    return <img src={media.url} alt="" loading="lazy" className={`w-full object-cover bg-zinc-900 ${className}`} />;
  }
  if (media.kind === 'video') {
    return <video src={`${media.url}#t=0.5`} preload="metadata" muted playsInline className={`w-full object-cover bg-black ${className}`} />;
  }
  const info = documentInfo(media.fileName);
  const icon = media.kind === 'audio' ? AUDIO : media.kind === 'model3d' ? CUBE : DOC;
  const tint = media.kind === 'audio' ? 'text-amber-300' : media.kind === 'model3d' ? 'text-violet-300' : 'text-emerald-300';
  return (
    <div className={`w-full flex flex-col items-center justify-center gap-1.5 bg-white/[0.03] ${tint} ${className}`}>
      <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {icon.map((d) => <path key={d} d={d} />)}
      </svg>
      <span className="text-[10px] font-semibold tracking-wider text-zinc-400">{media.kind === 'model3d' ? 'GLB' : info.ext || info.label}</span>
    </div>
  );
}

const DOC = ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h5'];
const AUDIO = ['M9 18V5l12-2v13', 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'];
const CUBE = [
  'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
  'M3.27 6.96L12 12.01l8.73-5.05', 'M12 22.08V12',
];
