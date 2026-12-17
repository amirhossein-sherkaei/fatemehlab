import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

type ArtIconProps = LucideProps & { title?: string };

function createArtIcon(asset: string): LucideIcon {
  const ArtIcon = (props: ArtIconProps) => {
    const {
      size = 24,
      className,
      style,
      title,
      role,
      id,
      color: _color,
      strokeWidth: _strokeWidth,
      absoluteStrokeWidth: _absoluteStrokeWidth,
      fill: _fill,
      stroke: _stroke,
      ...aria
    } = props;

    const cssSize = typeof size === 'string' ? size : `${size}px`;
    const numericSize = typeof size === 'number'
      ? size
      : Math.max(12, Math.min(256, Number.parseFloat(size) || 24));
    // Let existing Tailwind w-/h-/size- utility classes retain their original layout intent.
    const classes = className ?? '';
    const hasWidthClass = /(?:^|\s)(?:w-|size-)/.test(classes);
    const hasHeightClass = /(?:^|\s)(?:h-|size-)/.test(classes);
    const accessibleLabel = aria['aria-label'];
    const ariaHidden = aria['aria-hidden'] ?? (accessibleLabel ? undefined : true);

    return (
      <span
        id={id}
        title={title}
        role={role}
        aria-label={accessibleLabel}
        aria-labelledby={aria['aria-labelledby']}
        aria-describedby={aria['aria-describedby']}
        aria-hidden={ariaHidden}
        className={`fbl-store-icon-art ${className ?? ''}`.trim()}
        style={{
          ...(!hasWidthClass ? { width: cssSize } : {}),
          ...(!hasHeightClass ? { height: cssSize } : {}),
          flex: '0 0 auto',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          verticalAlign: 'middle',
          ...((style ?? {}) as CSSProperties),
        }}
      >
        <Image
          src={`/images/store-icons/${asset}.webp`}
          alt=""
          aria-hidden="true"
          width={Math.round(numericSize)}
          height={Math.round(numericSize)}
          draggable={false}
          className="fbl-store-icon-art__image"
          sizes={`${Math.round(numericSize)}px`}
        />
      </span>
    );
  };

  ArtIcon.displayName = `StoreIconArt(${asset})`;
  return ArtIcon as unknown as LucideIcon;
}

export const House = createArtIcon('home');
export const Home = createArtIcon('home');
export const LayoutGrid = createArtIcon('categories');
export const LayoutDashboard = createArtIcon('categories');
export const BookOpen = createArtIcon('journal');
export const BookOpenText = createArtIcon('journal');
export const ShoppingCart = createArtIcon('cart');
export const ShoppingBag = createArtIcon('shopping-bag');
export const Truck = createArtIcon('delivery');
export const UserRound = createArtIcon('profile');
export const User = createArtIcon('profile');
export const Heart = createArtIcon('favorite');
export const Search = createArtIcon('search');
export const Bell = createArtIcon('notification');
export const TicketPercent = createArtIcon('discount');
export const CreditCard = createArtIcon('credit-card');
export const WalletCards = createArtIcon('wallet');
export const ShieldCheck = createArtIcon('shield');
export const BadgeCheck = createArtIcon('medal');
export const ShieldAlert = createArtIcon('warning');
export const Star = createArtIcon('rating');
export const Sparkles = createArtIcon('sparkles');
export const Droplets = createArtIcon('droplet');
export const Leaf = createArtIcon('leaf');
export const Flame = createArtIcon('flame');
export const Wind = createArtIcon('hair-care');
export const Package = createArtIcon('package');
export const PackageCheck = createArtIcon('package-check');
export const PackageSearch = createArtIcon('package');
export const MapPin = createArtIcon('location');
export const Phone = createArtIcon('phone');
export const Mail = createArtIcon('mail');
export const MessageCircle = createArtIcon('message');
export const Headphones = createArtIcon('support');
export const HeadphonesIcon = createArtIcon('support');
export const Headset = createArtIcon('support');
export const Camera = createArtIcon('camera');
export const ImagePlus = createArtIcon('camera');
export const Eye = createArtIcon('eye');
export const Filter = createArtIcon('filter');
export const SlidersHorizontal = createArtIcon('filter');
export const GitCompareArrows = createArtIcon('compare');
export const Scale = createArtIcon('compare');
export const Calendar = createArtIcon('calendar');
export const Clock = createArtIcon('clock');
export const Clock3 = createArtIcon('clock');
export const Printer = createArtIcon('printer');
export const Share2 = createArtIcon('share');
export const ThumbsUp = createArtIcon('thumb-up');
export const ThumbsDown = createArtIcon('thumb-down');
export const KeyRound = createArtIcon('key');
export const Lock = createArtIcon('lock');
export const LockKeyhole = createArtIcon('lock');
export const Smartphone = createArtIcon('smartphone');
export const CheckCircle2 = createArtIcon('success');
export const AlertCircle = createArtIcon('warning');
export const AlertTriangle = createArtIcon('warning');
export const XCircle = createArtIcon('error');
export const Award = createArtIcon('medal');
export const Crown = createArtIcon('crown');
export const Gift = createArtIcon('gift');
export const Activity = createArtIcon('activity');
export const TrendingUp = createArtIcon('activity');
export const Users = createArtIcon('users');
