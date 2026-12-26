import { ArrowUpRight, CheckCircle2 } from 'lucide-react';

interface SourceExcerptBlockProps {
  excerpt: string;
  verified?: boolean;
  onJumpToSource?: (excerpt: string) => void;
  compact?: boolean;
}

export function SourceExcerptBlock({
  excerpt,
  verified = true,
  onJumpToSource,
  compact = false,
}: SourceExcerptBlockProps) {
  if (!excerpt) return null;

  return (
    <div
      className={`rounded-lg bg-[#F7F8FA] border border-[#E5E7EB] ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
          {verified && (
            <CheckCircle2
              className="w-3.5 h-3.5 text-[#047857] shrink-0"
              aria-hidden="true"
            />
          )}
          <span>
            {verified
              ? 'Extrait exact de ton cours'
              : 'Passage associé de ton cours'}
          </span>
        </div>
        {onJumpToSource && (
          <button
            type="button"
            onClick={() => onJumpToSource(excerpt)}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Voir dans le cours
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-sm text-[#374151] italic leading-relaxed">
        « {excerpt} »
      </p>
    </div>
  );
}
