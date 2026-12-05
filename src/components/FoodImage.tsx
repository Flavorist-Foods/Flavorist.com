import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_FOOD_IMAGE, resolveCatalogAssetUrl } from '../store/menuUtils';

interface FoodImageProps {
  src: string;
  alt: string;
  className?: string;
  darkSkeleton?: boolean;
  eager?: boolean;
  deferred?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  loading?: 'lazy' | 'eager';
  width?: number;
  height?: number;
  onLoadComplete?: () => void;
}

export const FoodImage: React.FC<FoodImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  darkSkeleton = false,
  eager = false,
  deferred = false,
  fetchPriority,
  loading = 'lazy',
  width = 480,
  height = 410,
  onLoadComplete,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [inView, setInView] = useState(eager);
  const [loaded, setLoaded] = useState(false);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [errored, setErrored] = useState(false);

  const normalizedSrc = resolveCatalogAssetUrl(src, undefined, alt);
  const activeSrc = fallbackUsed ? DEFAULT_FOOD_IMAGE : normalizedSrc;

  useEffect(() => {
    setLoaded(false);
    setFallbackUsed(false);
    setErrored(false);
  }, [src]);

  useEffect(() => {
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      setLoaded(true);
      onLoadComplete?.();
    }
  }, [activeSrc, inView, deferred, onLoadComplete]);

  useEffect(() => {
    if (eager) {
      setInView(true);
      return;
    }
    if (deferred) {
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [eager, deferred]);

  const shouldRenderImg = !errored && (eager || (!deferred && inView));

  if (errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 p-3 text-center ${
          darkSkeleton ? 'bg-chocolate-dark text-cream-gold' : 'bg-surface-container text-secondary'
        } ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg className="w-7 h-7 fill-current opacity-75 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z" />
        </svg>
        <span className="font-label text-label-sm leading-tight line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative w-full h-full">
      {!loaded && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${
            darkSkeleton ? 'img-skeleton-dark' : 'img-skeleton'
          }`}
        />
      )}
      {shouldRenderImg && (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          width={width}
          height={height}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority}
          referrerPolicy="no-referrer"
          onLoad={() => {
            setLoaded(true);
            onLoadComplete?.();
          }}
          onError={() => {
            if (!fallbackUsed && activeSrc !== DEFAULT_FOOD_IMAGE) {
              setFallbackUsed(true);
              return;
            }
            setErrored(true);
            onLoadComplete?.();
          }}
          className={`${className} transition-opacity duration-200 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};
