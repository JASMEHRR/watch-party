// Icons: lucide (the set Ascend uses), turned into inline SVG strings for buttons.
import {
  Bookmark,
  Camera,
  Captions,
  Check,
  Clapperboard,
  Copy,
  Crown,
  DoorOpen,
  Eye,
  EyeOff,
  Film,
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
} from 'lucide';

type IconNode = [string, Record<string, string | number | undefined>][];

function svg(node: IconNode): string {
  const inner = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(' ');
      return `<${tag} ${a}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
}

const n = (x: unknown) => svg(x as IconNode);

export const ICONS = {
  bookmark: n(Bookmark),
  camera: n(Camera),
  captions: n(Captions),
  check: n(Check),
  clapper: n(Clapperboard),
  copy: n(Copy),
  crown: n(Crown),
  door: n(DoorOpen),
  eye: n(Eye),
  eyeOff: n(EyeOff),
  film: n(Film),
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
  mic: n(Mic),
  micOff: n(MicOff),
  screen: n(MonitorUp),
  moon: n(Moon),
  palette: n(Palette),
  leave: n(PhoneOff),
  popout: n(PictureInPicture2),
  play: n(Play),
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
  upload: n(Upload),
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
    .join('\n');
  const style = doc.createElement('style');
  style.id = 'icon-styles';
  style.textContent = rules;
  doc.head.append(style);
}
