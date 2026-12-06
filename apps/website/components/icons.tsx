import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 16, children, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const GitHubIcon = ({ size = 20, ...props }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
    <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
  </svg>
);

export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" /></Icon>
);
export const ArrowRight = (p: IconProps) => <Icon {...p}><path d="M5 12h14m-5-5 5 5-5 5" /></Icon>;
export const Check = (p: IconProps) => <Icon {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Icon>;
export const Plus = (p: IconProps) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const Folder = (p: IconProps) => <Icon {...p}><path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17Z" /></Icon>;
export const Sidebar = (p: IconProps) => <Icon {...p}><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M9 5v14" /></Icon>;
export const Back = (p: IconProps) => <Icon {...p}><path d="M19 12H5m5-5-5 5 5 5" /></Icon>;
export const Forward = (p: IconProps) => <Icon {...p}><path d="M5 12h14m-5-5 5 5-5 5" /></Icon>;
export const Reload = (p: IconProps) => <Icon {...p}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" /></Icon>;
export const LinkIcon = (p: IconProps) => <Icon {...p}><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></Icon>;
export const Search = (p: IconProps) => <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Icon>;
export const Archive = (p: IconProps) => <Icon {...p}><rect x="3.5" y="4.5" width="17" height="4.5" rx="1" /><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" /></Icon>;
export const Gift = (p: IconProps) => <Icon {...p}><rect x="3.5" y="8" width="17" height="4" rx="1" /><path d="M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12M12 8v13M12 8S10.5 3.5 8 4.5 9 8 12 8Zm0 0s1.5-4.5 4-3.5S15 8 12 8Z" /></Icon>;
export const Split = (p: IconProps) => <Icon {...p}><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M12 5v14" /></Icon>;
export const Pause = (p: IconProps) => <Icon {...p}><path d="M9 6v12M15 6v12" /></Icon>;
export const Close = (p: IconProps) => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const Layers = (p: IconProps) => <Icon {...p}><path d="m12 4 8.5 4.5L12 13 3.5 8.5Z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /></Icon>;
export const Command = (p: IconProps) => <Icon {...p}><path d="M9 6.5a2.5 2.5 0 1 0-2.5 2.5H9V6.5Zm0 0V17.5M9 9h6m0-2.5A2.5 2.5 0 1 1 17.5 9H15V6.5Zm0 0v11M9 15H6.5A2.5 2.5 0 1 0 9 17.5Zm6 0h2.5a2.5 2.5 0 1 1-2.5 2.5" /></Icon>;
export const Palette = (p: IconProps) => <Icon {...p}><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.5-1-2.6 0-1 .8-1.7 1.8-1.7h2.1a3.8 3.8 0 0 0 3.8-3.8C20.5 6.9 16.7 3.5 12 3.5Z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7.5" r="1" /><circle cx="14.5" cy="7.5" r="1" /></Icon>;
export const Refresh = Reload;

/** The Zennia mark, served from the installer's own artwork. */
export function Mark({ size = 32, className = '' }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/shared/zennia-mark.svg" width={size} height={size} alt="" className={className} />;
}
