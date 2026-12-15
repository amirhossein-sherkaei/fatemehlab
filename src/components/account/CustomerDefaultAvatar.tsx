'use client';

import { useId } from 'react';

export type CustomerGender = 'female' | 'male' | null;

export default function CustomerDefaultAvatar({
  gender,
  className = 'h-full w-full',
}: {
  gender: CustomerGender;
  className?: string;
}) {
  const instanceId = useId().replace(/:/g, '');
  const backgroundId = `${instanceId}-avatar-bg`;
  const outfitId = `${instanceId}-avatar-outfit`;

  return (
    <svg
      viewBox="0 0 96 96"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={backgroundId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={gender === 'male' ? '#e7e8f0' : '#fff0f5'} />
          <stop offset="55%" stopColor={gender === 'male' ? '#d9d8e6' : '#f8dfeb'} />
          <stop offset="100%" stopColor="#eadbcf" />
        </linearGradient>

        <linearGradient id={outfitId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={gender === 'male' ? '#566078' : '#c64b83'} />
          <stop offset="100%" stopColor={gender === 'male' ? '#343c56' : '#923b69'} />
        </linearGradient>
      </defs>

      <circle cx="48" cy="48" r="48" fill={`url(#${backgroundId})`} />
      <circle cx="48" cy="48" r="43" fill="none" stroke="#ffffff" strokeOpacity=".72" strokeWidth="1.5" />
      <circle cx="48" cy="48" r="37" fill="#ffffff" fillOpacity=".15" />

      {gender === 'female' ? (
        <>
          <path
            d="M25 48 C22 31 29 16 43 13 C61 8 75 22 73 43 L72 66 C71 79 62 87 49 88 C35 88 26 80 24 67 Z"
            fill="#503344"
          />
          <path
            d="M39 58 L39 70 C39 77 34 79 26 83 C18 87 14 91 12 96 H84 C82 87 75 82 66 78 C59 75 57 71 57 58 Z"
            fill="#f1c9b9"
          />
          <path
            d="M12 96 C14 80 25 73 39 69 C43 75 53 75 57 69 C72 73 82 81 84 96 Z"
            fill={`url(#${outfitId})`}
          />
          <path d="M41 65 L48 76 L55 65" fill="none" stroke="#f7e9e7" strokeWidth="2" />
          <ellipse cx="48" cy="43" rx="16" ry="19" fill="#f1cdbd" />
          <path
            d="M31 42 C28 25 38 15 51 15 C66 15 73 28 67 44 C63 37 59 32 54 29 C48 35 41 38 31 39 Z"
            fill="#503344"
          />
          <path d="M34 46 C33 57 34 64 28 70 C24 74 25 79 30 82 C36 77 39 71 39 64" fill="#503344" />
          <path d="M62 46 C63 57 62 64 68 70 C72 74 71 79 66 82 C60 77 57 71 57 64" fill="#503344" />
          <path d="M41 44 Q44 42 46 44 M51 44 Q54 42 56 44" fill="none" stroke="#76504d" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M48 46 L47 51" stroke="#c38e81" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M44 56 Q48 59 52 56" fill="none" stroke="#ad6b76" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="30" cy="54" r="2" fill="#d2a65e" />
          <circle cx="66" cy="54" r="2" fill="#d2a65e" />
        </>
      ) : gender === 'male' ? (
        <>
          <path d="M28 43 C28 23 37 15 49 15 C64 15 71 25 69 43 L66 56 H30 Z" fill="#3c3540" />
          <path
            d="M40 59 L40 70 C40 76 33 79 25 83 C18 87 14 92 12 96 H84 C82 87 75 82 67 78 C59 75 56 71 56 59 Z"
            fill="#eac1ae"
          />
          <path d="M12 96 C15 80 25 73 39 69 L48 79 L57 69 C72 73 81 81 84 96 Z" fill={`url(#${outfitId})`} />
          <path d="M39 70 L48 82 L57 70 L53 96 H43 Z" fill="#f2e9e8" />
          <ellipse cx="48" cy="44" rx="16" ry="19" fill="#eac5b2" />
          <path d="M31 40 C31 23 40 16 51 16 C63 16 70 25 67 39 C60 35 56 31 53 27 C47 34 40 37 31 38 Z" fill="#3c3540" />
          <path d="M41 44 Q44 42 46 44 M51 44 Q54 42 56 44" fill="none" stroke="#684e4b" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M48 46 L47 52" stroke="#bd8c7c" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M44 56 Q48 58 52 56" fill="none" stroke="#a76b70" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M34 37 Q39 34 44 36 M52 36 Q58 34 62 37" fill="none" stroke="#3c3540" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M28 45 C25 25 35 15 49 14 C65 13 73 28 69 48 L66 66 C64 78 57 84 48 85 C38 85 30 78 28 66 Z" fill="#61505a" />
          <path
            d="M40 59 L40 70 C40 76 34 79 26 83 C19 87 14 91 12 96 H84 C82 87 75 82 67 78 C59 75 56 71 56 59 Z"
            fill="#edc8b7"
          />
          <path d="M12 96 C15 80 25 73 39 69 C43 75 53 75 57 69 C72 73 82 81 84 96 Z" fill={`url(#${outfitId})`} />
          <path d="M39 70 L48 79 L57 70" fill="none" stroke="#f8e9e9" strokeWidth="2" />
          <ellipse cx="48" cy="44" rx="16" ry="19" fill="#edc8b7" />
          <path d="M31 41 C29 25 38 16 51 16 C65 16 72 27 67 43 C62 36 57 32 53 29 C47 35 40 38 31 39 Z" fill="#61505a" />
          <path d="M41 44 Q44 42 46 44 M51 44 Q54 42 56 44" fill="none" stroke="#765654" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M48 46 L47 52" stroke="#c18d80" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M44 56 Q48 58 52 56" fill="none" stroke="#ad7079" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}

      <path d="M17 25 L19 20 L21 25 L26 27 L21 29 L19 34 L17 29 L12 27 Z" fill="#ffffff" fillOpacity=".72" />
      <circle cx="76" cy="65" r="2" fill="#d5aa6d" fillOpacity=".85" />
      <circle cx="20" cy="69" r="1.5" fill="#ffffff" fillOpacity=".85" />
    </svg>
  );
}