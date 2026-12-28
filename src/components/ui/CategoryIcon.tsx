import {
  BookOpen,
  BookmarkCheck,
  Compass,
  Feather,
  Globe,
  GraduationCap,
  Hourglass,
  Landmark,
  Languages,
  Layers,
  MessageSquare,
  Palette,
  PenLine,
  ScrollText,
  SearchCode,
  UserRound,
  Users,
} from 'lucide-react';
import type { CategoryIconKey } from '../../lib/editorialCategories';

export function CategoryIcon({
  name,
  className = 'w-5 h-5',
  strokeWidth = 1.75,
}: {
  name: CategoryIconKey;
  className?: string;
  strokeWidth?: number;
}) {
  switch (name) {
    case 'compass':
      return <Compass className={className} strokeWidth={strokeWidth} />;
    case 'book-open':
      return <BookOpen className={className} strokeWidth={strokeWidth} />;
    case 'feather':
      return <Feather className={className} strokeWidth={strokeWidth} />;
    case 'scroll-text':
      return <ScrollText className={className} strokeWidth={strokeWidth} />;
    case 'search-code':
      return <SearchCode className={className} strokeWidth={strokeWidth} />;
    case 'pen-line':
      return <PenLine className={className} strokeWidth={strokeWidth} />;
    case 'users':
      return <Users className={className} strokeWidth={strokeWidth} />;
    case 'landmark':
      return <Landmark className={className} strokeWidth={strokeWidth} />;
    case 'hourglass':
      return <Hourglass className={className} strokeWidth={strokeWidth} />;
    case 'palette':
      return <Palette className={className} strokeWidth={strokeWidth} />;
    case 'message-square':
      return <MessageSquare className={className} strokeWidth={strokeWidth} />;
    case 'bookmark-check':
      return <BookmarkCheck className={className} strokeWidth={strokeWidth} />;
    case 'languages':
      return <Languages className={className} strokeWidth={strokeWidth} />;
    case 'layers':
      return <Layers className={className} strokeWidth={strokeWidth} />;
    case 'globe':
      return <Globe className={className} strokeWidth={strokeWidth} />;
    case 'graduation-cap':
      return <GraduationCap className={className} strokeWidth={strokeWidth} />;
    case 'user-round':
      return <UserRound className={className} strokeWidth={strokeWidth} />;
    default:
      return <BookOpen className={className} strokeWidth={strokeWidth} />;
  }
}
