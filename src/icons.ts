// Icons: lucide (the set Ascend uses), turned into inline SVG strings for buttons.
import {
  Bookmark,
  Ellipsis,
  Gamepad2,
  User,
  CalendarPlus,
  Mail,
  Pencil,
  MessageCircle,
  Compass,
  Cloud,
  CloudLightning,
  TreePalm,
  SquarePlay,
  Diamond,
  Target,
  Wallpaper,
  AppWindow,
  House,
  Disc3,
  ShipWheel,
  Sun,
  Camera,
  Captions,
  Check,
  CircleDot,
  Clapperboard,
  Copy,
  Crown,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Gauge,
  Globe,
  Hand,
  Keyboard,
  LayoutGrid,
  Link,
  ListVideo,
  Lock,
  Maximize,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Moon,
  Palette,
  PhoneOff,
  PictureInPicture2,
  Pause,
  Play,
  Plus,
  Puzzle,
  QrCode,
  RefreshCw,
  Settings,
  ShieldAlert,
  Smile,
  Sparkles,
  Star,
  Ticket,
  Timer,
  Upload,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Trash2,
  Fish,
  Tv,
} from 'lucide';

type IconNode = [string, Record<string, string | number | undefined>][];

function svg(node: IconNode): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner(node)}</svg>`;
}

function inner(node: IconNode): string {
  return node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
}

/** The Pro mark: a cyan disc with the sparkle. Marks Pro buttons and people who have Pro, with no tiny text. */
const PRO_BADGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#67e8f9"/><stop offset="1" stop-color="#0891b2"/></linearGradient></defs><circle cx="12" cy="12" r="12" fill="url(#g)"/><g transform="translate(5 5) scale(0.5833)" fill="none" stroke="#02040a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner(Sparkles as unknown as IconNode)}</g></svg>`;

const n = (x: unknown) => svg(x as IconNode);

export const ICONS = {
  bookmark: n(Bookmark),
  camera: n(Camera),
  captions: n(Captions),
  check: n(Check),
  rec: n(CircleDot),
  clapper: n(Clapperboard),
  copy: n(Copy),
  crown: n(Crown),
  disc: n(Disc3),
  door: n(DoorOpen),
  download: n(Download),
  eye: n(Eye),
  eyeOff: n(EyeOff),
  film: n(Film),
  folder: n(FolderOpen),
  gauge: n(Gauge),
  globe: n(Globe),
  hand: n(Hand),
  keyboard: n(Keyboard),
  layout: n(LayoutGrid),
  link: n(Link),
  queue: n(ListVideo),
  lock: n(Lock),
  maximize: n(Maximize),
  message: n(MessageSquare),
  calendar: n(CalendarPlus),
  mail: n(Mail),
  chat: n(MessageCircle),
  mic: n(Mic),
  edit: n(Pencil),
  micOff: n(MicOff),
  screen: n(MonitorUp),
  moon: n(Moon),
  sun: n(Sun),
  shipWheel: n(ShipWheel),
  compass: n(Compass),
  cloud: n(Cloud),
  bolt: n(CloudLightning),
  palm: n(TreePalm),
  play2: n(SquarePlay),
  diamond: n(Diamond),
  target: n(Target),
  wallpaper: n(Wallpaper),
  window: n(AppWindow),
  home: n(House),
  palette: n(Palette),
  leave: n(PhoneOff),
  popout: n(PictureInPicture2),
  play: n(Play),
  pause: n(Pause),
  plus: n(Plus),
  puzzle: n(Puzzle),
  qr: n(QrCode),
  sync: n(RefreshCw),
  settings: n(Settings),
  shield: n(ShieldAlert),
  smile: n(Smile),
  sparkles: n(Sparkles),
  star: n(Star),
  ticket: n(Ticket),
  timer: n(Timer),
  trash: n(Trash2),
  upload: n(Upload),
  user: n(User),
  more: n(Ellipsis),
  game: n(Gamepad2),
  fish: n(Fish),
  tv: n(Tv),
  users: n(Users),
  cam: n(Video),
  camOff: n(VideoOff),
  speaker: n(Volume2),
  speakerOff: n(VolumeX),
  wifi: n(Wifi),
  x: n(X),
};

export type IconName = keyof typeof ICONS;

/**
 * Lets any element show an icon with data-icon="name". The icon is drawn by CSS
 * (a mask on ::before), so code that changes a button's text keeps its icon.
 */
export function installIconStyles(doc: Document = document): void {
  if (doc.getElementById('icon-styles')) return;
  const rules = Object.entries(ICONS)
    .map(([name, markup]) => `[data-icon="${name}"]{--icon:url("data:image/svg+xml,${encodeURIComponent(markup)}")}`)
    .join('\n')
    .concat(`\n:root{--pro-badge:url("data:image/svg+xml,${encodeURIComponent(PRO_BADGE)}")}`);
  const style = doc.createElement('style');
  style.id = 'icon-styles';
  style.textContent = rules;
  doc.head.append(style);
}
