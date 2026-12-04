import {
  BookOpen,
  CircleHelp,
  FileText,
  Code2,
  FolderSearch,
  History,
  Lock,
  Radar,
  ScanSearch,
  ShieldCheck,
  UserCog,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = { to: string; label: string; Icon: LucideIcon; hint: string };

export const NAV: NavItem[] = [
  { to: '/', label: 'Scan', Icon: ScanSearch, hint: 'Check a message, link or file' },
  { to: '/safety', label: 'Safety', Icon: ShieldCheck, hint: 'Digital safety suite' },
  { to: '/cases', label: 'Investigations', Icon: FolderSearch, hint: 'Group evidence into cases' },
  {
    to: '/intelligence',
    label: 'Intelligence',
    Icon: Radar,
    hint: 'Trends, explorer, fraud graph',
  },
  { to: '/history', label: 'History', Icon: History, hint: 'Your recent checks (this browser)' },
  { to: '/developers', label: 'API', Icon: Code2, hint: 'Free developer API and keys' },
  { to: '/about', label: 'About', Icon: BookOpen, hint: 'How Detecto works' },
];

export const EXTRA_NAV: NavItem[] = [
  { to: '/faq', label: 'FAQ', Icon: CircleHelp, hint: 'Common questions answered' },
  { to: '/privacy', label: 'Privacy', Icon: Lock, hint: 'What is stored and for how long' },
  { to: '/terms', label: 'Terms', Icon: FileText, hint: 'Terms of use' },
  { to: '/admin', label: 'Staff console', Icon: UserCog, hint: 'Analyst and admin sign-in' },
];
