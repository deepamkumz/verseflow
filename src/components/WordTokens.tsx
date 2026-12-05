import React from 'react';
import type { AlbumPalette, LyricsLine } from '../shared/types';

interface WordTokensProps {
  line: LyricsLine;
  activeWordIndex: number;
  wordProgress: number;
  palette: AlbumPalette;
  variant?: 'glow' | 'code' | 'minimal';
  beatBoost?: number;
}

export const WordTokens: React.FC<WordTokensProps> = ({
  line,
  activeWordIndex,
  wordProgress,
  palette,
  variant = 'glow',
  beatBoost = 0
}) => {
  if (line.words.length === 0) {
    return <span>{line.text}</span>;
  }

  return (
    <span className={`vf-word-line vf-word-line--${variant}`}>
      {line.words.map((word, idx) => {
        const isPast = idx < activeWordIndex;
        const isActive = idx === activeWordIndex;
        const fillPct = isPast ? 100 : isActive ? Math.round(wordProgress * 100) : 0;

        if (variant === 'code') {
          const activeGlow = isActive ? `0 0 18px ${palette.primary}99` : 'none';
          const color = isPast
            ? palette.secondary
            : isActive
              ? '#ffffff'
              : 'rgba(186, 198, 224, 0.36)';
          return (
            <span
              key={`${line.index}-${idx}`}
              className={`vf-word vf-word--code ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''}`}
              style={{
                color,
                textShadow: activeGlow,
                transform: isActive ? `translateY(${(-2 - beatBoost * 2).toFixed(1)}px)` : 'none'
              }}
            >
              {word.text}
            </span>
          );
        }

        const scale = isActive ? 1 + 0.045 + beatBoost * 0.05 : 1;
        const bgGradient = isPast
          ? 'linear-gradient(90deg, #ffffff 0%, #ffffff 100%)'
          : isActive
            ? `linear-gradient(90deg, #ffffff 0%, ${palette.primary} ${Math.max(8, fillPct)}%, rgba(255,255,255,0.34) ${Math.min(100, fillPct + 14)}%)`
            : 'linear-gradient(90deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.34) 100%)';

        return (
          <span
            key={`${line.index}-${idx}`}
            className={`vf-word ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''}`}
            style={{
              backgroundImage: bgGradient,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              transform: `translateY(${isActive ? (-2 - beatBoost * 3).toFixed(1) : '0'}px) scale(${scale.toFixed(3)})`,
              filter: isActive
                ? `drop-shadow(0 0 ${10 + beatBoost * 12}px ${palette.glow}aa)`
                : isPast
                  ? `drop-shadow(0 0 6px ${palette.primary}44)`
                  : 'none'
            }}
          >
            {word.text}
          </span>
        );
      })}
    </span>
  );
};
