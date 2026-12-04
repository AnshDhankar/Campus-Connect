import React, { useState, useEffect } from 'react';
import { Landmark } from 'lucide-react';

interface InstitutionLogoProps {
  logo?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  isDarkMode?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<InstitutionLogoProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-md p-0.5',
  sm: 'w-8 h-8 rounded-lg p-1',
  md: 'w-10 h-10 rounded-xl p-1',
  lg: 'w-12 h-12 sm:w-14 sm:h-14 rounded-xl p-1.5',
  xl: 'w-16 h-16 rounded-xl p-2',
};

const ICON_CLASSES: Record<NonNullable<InstitutionLogoProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-7 h-7',
};

export default function InstitutionLogo({
  logo,
  name,
  size = 'md',
  className = '',
  isDarkMode = false,
}: InstitutionLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setFallbackFailed(false);
  }, [logo]);

  const trimmedLogo = typeof logo === 'string' ? logo.trim() : '';
  const hasCustomLogo = Boolean(trimmedLogo) && !imgFailed;
  const activeSrc = hasCustomLogo ? trimmedLogo : '/uploads/default-institution.svg';

  return (
    <div
      className={`shrink-0 aspect-square overflow-hidden flex items-center justify-center border shadow-2xs select-none ${
        isDarkMode
          ? 'bg-white border-charcoal-700'
          : 'bg-white border-slate-200'
      } ${SIZE_CLASSES[size]} ${className}`}
      title={name || 'Educational Institution'}
    >
      {!fallbackFailed ? (
        <img
          src={activeSrc}
          alt={name ? `${name} logo` : 'Institution logo'}
          className="w-full h-full object-contain block"
          referrerPolicy="no-referrer"
          onError={() => {
            if (hasCustomLogo) {
              setImgFailed(true);
            } else {
              setFallbackFailed(true);
            }
          }}
        />
      ) : (
        <Landmark className={`${ICON_CLASSES[size]} text-navy-900`} />
      )}
    </div>
  );
}
