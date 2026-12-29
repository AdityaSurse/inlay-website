"use client";

import React, { useRef, useEffect, useState } from 'react';

export interface ReadingTextRevealProps {
  /** One paragraph per entry. */
  segments: string[];
  className?: string;
}

export const ReadingTextReveal = ({ segments: storySegments, className = "" }: ReadingTextRevealProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [revealedWordCount, setRevealedWordCount] = useState(0);

  const allWords = storySegments.flatMap(segment => segment.split(' '));
  const totalWords = allWords.length;

  useEffect(() => {
    let rafId: number | null = null;
    let targetProgress = 0;
    let currentProgress = 0;

    const smoothScroll = () => {
      const difference = targetProgress - currentProgress;
      currentProgress += difference * 0.12;
      
      if (Math.abs(targetProgress - currentProgress) > 0.001) {
        const wordsToReveal = Math.floor(currentProgress * totalWords);
        setRevealedWordCount(wordsToReveal);
        rafId = requestAnimationFrame(smoothScroll);
      } else {
        setRevealedWordCount(Math.floor(targetProgress * totalWords));
      }
    };

    const handleScroll = () => {
      if (!containerRef.current) return;

      const container = containerRef.current;
      const rect = container.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      
      const eyeLevel = windowHeight * 0.62;
      
      const animationStart = rect.top + window.scrollY - eyeLevel;
      const animationEnd = rect.top + window.scrollY + rect.height - eyeLevel;
      const scrollDistance = animationEnd - animationStart;
      const currentScroll = window.scrollY;
      
      let progress = (currentScroll - animationStart) / scrollDistance;
      targetProgress = Math.max(0, Math.min(1, progress));
      
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      
      rafId = requestAnimationFrame(smoothScroll);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [totalWords]);

  let wordIndex = 0;

  return (
    <div ref={containerRef} className={className}>
      {storySegments.map((segment, segmentIndex) => {
        const segmentWords = segment.split(' ');
        const segmentStartIndex = wordIndex;
        wordIndex += segmentWords.length;
        return (
          <p key={segmentIndex}>
            {segmentWords.map((word, i) => (
              <span
                key={i}
                className="transition-opacity duration-300 ease-out motion-reduce:!opacity-100"
                style={{ opacity: segmentStartIndex + i < revealedWordCount ? 1 : 0.28 }}
              >
                {word}{' '}
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
};

export default ReadingTextReveal;
