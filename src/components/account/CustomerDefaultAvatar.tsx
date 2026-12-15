import { useId } from 'react';

type CustomerDefaultAvatarProps = {
  gender?: string | null;
  className?: string;
  size?: number;
};

export function CustomerDefaultAvatar({
  gender,
  className = '',
  size = 96,
}: CustomerDefaultAvatarProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const variant =
    gender === 'female'
      ? 'female'
      : gender === 'male'
        ? 'male'
        : 'neutral';

  const isFemale = variant === 'female';
  const isMale = variant === 'male';

  const label = isFemale
    ? 'آواتار زنانه'
    : isMale
      ? 'آواتار مردانه'
      : 'آواتار خنثی';

  const palette = isFemale
    ? {
        bg1: '#FFF5F5',
        bg2: '#EBCBD4',
        accent: '#BD8A78',
        accentSoft: '#E7B8C2',
        skin1: '#FFE0CE',
        skin2: '#D99F88',
        hair1: '#5A3035',
        hair2: '#2D2028',
        cloth1: '#C77C91',
        cloth2: '#713D55',
      }
    : isMale
      ? {
          bg1: '#F3F4EC',
          bg2: '#BFD2C9',
          accent: '#A88F68',
          accentSoft: '#D6C6A7',
          skin1: '#F4D1B7',
          skin2: '#C58D71',
          hair1: '#51443F',
          hair2: '#24262B',
          cloth1: '#527477',
          cloth2: '#263F48',
        }
      : {
          bg1: '#FFFAEF',
          bg2: '#E8D9BC',
          accent: '#B99A62',
          accentSoft: '#E0C995',
          skin1: '#F5DEC2',
          skin2: '#D8BC91',
          hair1: '#B99A62',
          hair2: '#927448',
          cloth1: '#B99A62',
          cloth2: '#927448',
        };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={label}
      fill="none"
    >
      <defs>
        <radialGradient id={`${id}-background`} cx="36%" cy="24%" r="90%">
          <stop offset="0%" stopColor={palette.bg1} />
          <stop offset="100%" stopColor={palette.bg2} />
        </radialGradient>

        <linearGradient id={`${id}-skin`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.skin1} />
          <stop offset="100%" stopColor={palette.skin2} />
        </linearGradient>

        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.hair1} />
          <stop offset="100%" stopColor={palette.hair2} />
        </linearGradient>

        <linearGradient id={`${id}-clothing`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.cloth1} />
          <stop offset="100%" stopColor={palette.cloth2} />
        </linearGradient>

        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F4E4BD" />
          <stop offset="48%" stopColor="#B38C4D" />
          <stop offset="100%" stopColor="#E9D3A0" />
        </linearGradient>

        <clipPath id={`${id}-clip`}>
          <circle cx="64" cy="64" r="59" />
        </clipPath>

        <filter id={`${id}-shadow`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      {/* Premium circular frame */}
      <circle cx="64" cy="65" r="62" fill="#806647" opacity=".10" filter={`url(#${id}-shadow)`} />
      <circle cx="64" cy="64" r="62" fill="#FFFDF9" />
      <circle cx="64" cy="64" r="60.7" stroke={`url(#${id}-gold)`} strokeWidth="1.5" />
      <circle cx="64" cy="64" r="57.7" stroke="#FFFFFF" strokeOpacity=".8" strokeWidth=".7" />

      <g clipPath={`url(#${id}-clip)`}>
        <circle cx="64" cy="64" r="59" fill={`url(#${id}-background)`} />

        {isFemale && (
          <>
            {/* Soft ornamental background */}
            <circle cx="64" cy="42" r="34" stroke="#FFFFFF" strokeOpacity=".35" />
            <circle cx="64" cy="42" r="29" stroke={palette.accent} strokeOpacity=".18" />
            <path
              d="M30 112 Q64 95 98 112"
              stroke="#FFFFFF"
              strokeOpacity=".35"
              strokeWidth="1"
            />

            {/* Shoulders and elegant outfit */}
            <path
              d="M12 132 C16 111 27 100 44 96 C51 94 57 92 64 92 C72 92 79 94 86 96 C103 100 113 112 116 132Z"
              fill={`url(#${id}-clothing)`}
            />
            <path
              d="M43 97 L54 111 L64 102 L74 111 L85 97"
              stroke="#F7E5D5"
              strokeWidth="1.6"
              strokeOpacity=".9"
            />
            <path
              d="M53 109 Q64 118 75 109"
              stroke={palette.accentSoft}
              strokeWidth="1"
              opacity=".8"
            />

            {/* Long flowing hair */}
            <path
              d="M31 70 C25 54 26 35 33 22 C41 7 56 4 70 7 C91 10 102 28 100 51 C98 69 96 86 99 99 C91 105 82 101 78 94 L47 101 C36 98 30 87 31 70Z"
              fill={`url(#${id}-hair)`}
            />

            {/* Neck */}
            <path
              d="M54 77 L54 98 Q64 106 75 97 L74 77Z"
              fill={`url(#${id}-skin)`}
            />

            {/* Face */}
            <path
              d="M42 37 C42 24 52 17 64 18 C79 18 88 29 87 44 L85 65 C83 79 74 87 64 88 C53 87 44 78 42 65Z"
              fill={`url(#${id}-skin)`}
            />

            {/* Ears */}
            <path d="M43 54 Q35 50 38 62 Q40 67 44 65" fill={palette.skin1} />
            <path d="M85 54 Q93 50 90 62 Q88 67 84 65" fill={palette.skin1} />

            {/* Hairline and side locks */}
            <path
              d="M35 48 C31 29 41 13 57 10 C75 6 93 19 96 37 C88 34 81 28 77 21 C71 33 55 38 40 47 L39 59Z"
              fill={`url(#${id}-hair)`}
            />
            <path
              d="M37 48 C31 62 35 81 31 96 C28 91 25 80 27 66 C27 55 29 47 35 38Z"
              fill={palette.hair2}
            />
            <path
              d="M88 43 C96 59 91 80 98 96 C103 86 104 70 100 56 C98 46 94 39 90 34Z"
              fill={palette.hair2}
            />
            <path
              d="M42 21 Q51 12 61 12"
              stroke="#A87873"
              strokeWidth="1.3"
              strokeLinecap="round"
              opacity=".55"
            />

            {/* Facial details */}
            <path d="M48 51 Q54 48 59 51" stroke="#65434A" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M69 51 Q75 48 80 51" stroke="#65434A" strokeWidth="1.5" strokeLinecap="round" />

            <path d="M49 57 Q54 61 59 57" stroke="#47343A" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M69 57 Q74 61 79 57" stroke="#47343A" strokeWidth="1.7" strokeLinecap="round" />

            <circle cx="55" cy="57" r="1.2" fill="#352A30" />
            <circle cx="75" cy="57" r="1.2" fill="#352A30" />

            <path d="M64 58 L62 67 Q64 69 67 67" stroke="#C48E7D" strokeWidth="1.1" strokeLinecap="round" />
            <path d="M58 74 Q64 78 70 74" stroke="#A65E70" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M60 73 Q64 71 68 73" stroke="#F5B6B6" strokeWidth="1" opacity=".8" />

            <ellipse cx="48" cy="67" rx="4" ry="2.2" fill="#E9A3A8" opacity=".20" />
            <ellipse cx="80" cy="67" rx="4" ry="2.2" fill="#E9A3A8" opacity=".20" />

            {/* Fine earrings */}
            <circle cx="40" cy="67" r="2" fill={`url(#${id}-gold)`} />
            <path d="M40 69 Q38 74 41 76" stroke={palette.accent} strokeWidth="1" />
            <circle cx="41" cy="77" r="2.2" fill={`url(#${id}-gold)`} />

            <circle cx="88" cy="67" r="2" fill={`url(#${id}-gold)`} />
            <path d="M88 69 Q90 74 87 76" stroke={palette.accent} strokeWidth="1" />
            <circle cx="87" cy="77" r="2.2" fill={`url(#${id}-gold)`} />

            {/* Delicate necklace */}
            <path d="M51 99 Q64 113 77 99" stroke={`url(#${id}-gold)`} strokeWidth="1.4" />
            <circle cx="64" cy="108" r="2.1" fill="#F2DCA9" stroke={palette.accent} strokeWidth=".6" />
          </>
        )}

        {isMale && (
          <>
            {/* Cool, restrained background ornament */}
            <circle cx="64" cy="42" r="34" stroke="#FFFFFF" strokeOpacity=".42" />
            <circle cx="64" cy="42" r="29" stroke={palette.accent} strokeOpacity=".22" />
            <path
              d="M27 109 Q64 96 101 109"
              stroke="#FFFFFF"
              strokeOpacity=".4"
              strokeWidth="1"
            />

            {/* Tailored jacket */}
            <path
              d="M10 132 C15 110 27 100 44 96 C51 94 57 93 64 93 C72 93 79 94 86 96 C103 100 113 112 118 132Z"
              fill={`url(#${id}-clothing)`}
            />
            <path
              d="M44 96 L54 110 L64 102 L75 110 L85 96"
              fill="#E6E7D9"
              stroke="#F5F1E4"
              strokeWidth="1.2"
            />
            <path d="M54 110 L64 126 L75 110" fill="#334C51" opacity=".85" />

            {/* Neck */}
            <path
              d="M54 77 L54 98 Q64 105 75 97 L74 76Z"
              fill={`url(#${id}-skin)`}
            />

            {/* Hair behind face */}
            <path
              d="M32 51 C29 32 37 15 52 10 C66 4 86 10 94 24 C101 36 98 55 94 69 L88 78 L38 77 L32 64Z"
              fill={`url(#${id}-hair)`}
            />

            {/* Broad, masculine face */}
            <path
              d="M39 35 C39 21 50 15 64 15 C79 15 89 25 89 40 L87 63 C85 76 77 85 64 88 C51 85 43 76 41 63Z"
              fill={`url(#${id}-skin)`}
            />

            {/* Ears */}
            <path d="M41 52 Q31 47 35 64 Q37 69 42 65" fill={palette.skin1} />
            <path d="M87 52 Q97 47 93 64 Q91 69 86 65" fill={palette.skin1} />

            {/* Short, clean-cut hairstyle */}
            <path
              d="M35 47 C31 28 41 12 57 9 C76 5 93 17 95 34 C90 31 86 26 83 20 C78 27 68 31 58 31 C49 31 42 37 35 47Z"
              fill={`url(#${id}-hair)`}
            />
            <path
              d="M35 43 Q31 54 36 66 L40 68 L41 45Z"
              fill={palette.hair2}
            />
            <path
              d="M91 43 Q96 54 91 66 L87 68 L87 45Z"
              fill={palette.hair2}
            />
            <path
              d="M49 17 Q63 8 78 16"
              stroke="#A8998B"
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity=".4"
            />

            {/* Distinct brows and eyes */}
            <path d="M47 49 Q54 45 60 49" stroke="#453632" strokeWidth="2" strokeLinecap="round" />
            <path d="M68 49 Q75 45 81 49" stroke="#453632" strokeWidth="2" strokeLinecap="round" />

            <path d="M49 56 Q54 59 59 56" stroke="#332D2C" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M69 56 Q74 59 79 56" stroke="#332D2C" strokeWidth="1.8" strokeLinecap="round" />

            <circle cx="54" cy="56" r="1.3" fill="#292827" />
            <circle cx="74" cy="56" r="1.3" fill="#292827" />

            <path d="M64 57 L62 67 Q64 69 67 67" stroke="#B77F68" strokeWidth="1.2" strokeLinecap="round" />

            {/* Trimmed beard: clearly different lower-face silhouette */}
            <path
              d="M39 62 C40 72 45 82 53 87 C60 93 69 93 77 87 C85 81 89 71 89 61 C93 72 89 88 80 96 C72 103 56 103 47 96 C37 88 33 74 39 62Z"
              fill={`url(#${id}-hair)`}
            />
            <path
              d="M52 68 Q57 65 62 69 Q64 72 66 69 Q72 65 77 68"
              stroke={palette.hair2}
              strokeWidth="2.1"
              strokeLinecap="round"
            />

            {/* Mouth kept visible */}
            <path d="M58 78 Q64 81 70 78" stroke="#754C45" strokeWidth="1.7" strokeLinecap="round" />

            {/* Beard definition */}
            <path d="M45 75 Q47 84 55 89" stroke="#988073" strokeWidth=".8" opacity=".55" />
            <path d="M83 75 Q81 84 73 89" stroke="#988073" strokeWidth=".8" opacity=".55" />
            <path d="M58 91 Q64 94 70 91" stroke="#988073" strokeWidth=".8" opacity=".5" />
          </>
        )}

        {!isFemale && !isMale && (
          <>
            {/* Abstract neutral medallion: no face, hair or human silhouette */}
            <circle cx="64" cy="64" r="43" stroke={`url(#${id}-gold)`} strokeWidth="1" opacity=".78" />
            <circle cx="64" cy="64" r="36" stroke="#FFFFFF" strokeWidth="1" opacity=".9" />
            <circle cx="64" cy="64" r="31" stroke={palette.accent} strokeWidth=".7" opacity=".45" />

            {/* Four-point botanical gemstone */}
            <path
              d="M64 27 C70 43 78 51 95 64 C78 77 70 85 64 101 C58 85 50 77 33 64 C50 51 58 43 64 27Z"
              fill={`url(#${id}-gold)`}
              fillOpacity=".24"
              stroke={`url(#${id}-gold)`}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />

            <path
              d="M64 38 L83 64 L64 90 L45 64Z"
              fill="#FFFCF5"
              fillOpacity=".68"
              stroke={palette.accent}
              strokeWidth="1.1"
              strokeLinejoin="round"
            />

            <path
              d="M64 46 L76 64 L64 82 L52 64Z"
              fill={`url(#${id}-gold)`}
              fillOpacity=".4"
              stroke="#B99A62"
              strokeWidth=".9"
            />

            <path
              d="M64 53 L71 64 L64 75 L57 64Z"
              fill="#FFF9EB"
              stroke="#B99A62"
              strokeWidth=".8"
            />

            <circle cx="64" cy="64" r="3" fill="#B99A62" />

            {/* Small jewel details */}
            <path d="M64 16 L67 21 L64 26 L61 21Z" fill="#B99A62" />
            <path d="M64 102 L67 107 L64 112 L61 107Z" fill="#B99A62" />
            <path d="M16 64 L21 61 L26 64 L21 67Z" fill="#B99A62" />
            <path d="M102 64 L107 61 L112 64 L107 67Z" fill="#B99A62" />

            <circle cx="34" cy="34" r="1.7" fill="#C5A675" />
            <circle cx="94" cy="34" r="1.7" fill="#C5A675" />
            <circle cx="34" cy="94" r="1.7" fill="#C5A675" />
            <circle cx="94" cy="94" r="1.7" fill="#C5A675" />

            {/* Delicate orbit lines */}
            <path
              d="M42 19 Q64 7 86 19 M42 109 Q64 121 86 109"
              stroke="#B99A62"
              strokeWidth=".7"
              opacity=".48"
            />
          </>
        )}
      </g>

      {/* Final fine metallic outline */}
      <circle cx="64" cy="64" r="59.5" stroke={`url(#${id}-gold)`} strokeWidth="1.15" />
      <circle cx="64" cy="64" r="56.8" stroke="#FFFFFF" strokeOpacity=".65" strokeWidth=".65" />
    </svg>
  );
}

export default CustomerDefaultAvatar;