import * as React from "react"

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number
}

function createIcon(
  displayName: string,
  paths: React.ReactNode
): React.FC<IconProps> {
  const Comp: React.FC<IconProps> = React.memo(
    ({ size = 16, className, ...props }) => (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
        {...props}
      >
        {paths}
      </svg>
    )
  )
  Comp.displayName = displayName
  return Comp
}

export const BookmarkIcon = createIcon(
  "BookmarkIcon",
  <path d="M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8v15.4a.6.6 0 0 1-.96.48L12 16.9l-5.04 3.78A.6.6 0 0 1 6 20.2V4.8Z" />
)

export const TabDeckLogo: React.FC<{ size?: number; className?: string }> =
  React.memo(({ size = 28, className }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="tdLogoBg"
          x1="18"
          y1="6"
          x2="110"
          y2="124"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="52%" stopColor="#0071E3" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
        <radialGradient
          id="tdLogoGlow"
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(38 14) rotate(50) scale(92 82)"
        >
          <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#0071E3" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#tdLogoBg)" />
      <rect
        x="4"
        y="4"
        width="120"
        height="120"
        rx="28"
        fill="url(#tdLogoGlow)"
      />
      <rect x="26" y="27" width="44" height="14" rx="7" fill="#FFFFFF" />
      <rect
        x="76"
        y="27"
        width="26"
        height="14"
        rx="7"
        fill="#FFFFFF"
        fillOpacity="0.42"
      />
      <rect x="26" y="48" width="37" height="53" rx="10" fill="#FFFFFF" />
      <rect
        x="70"
        y="48"
        width="32"
        height="23"
        rx="8"
        fill="#FFFFFF"
        fillOpacity="0.88"
      />
      <rect
        x="70"
        y="78"
        width="32"
        height="23"
        rx="8"
        fill="#FFFFFF"
        fillOpacity="0.48"
      />
    </svg>
  ))
TabDeckLogo.displayName = "TabDeckLogo"

export const BookmarkPlusIcon = createIcon(
  "BookmarkPlusIcon",
  <>
    <path d="M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8v15.4a.6.6 0 0 1-.96.48L12 16.9l-5.04 3.78A.6.6 0 0 1 6 20.2V4.8Z" />
    <path d="M12 7.5v5M9.5 10h5" />
  </>
)

export const StarIcon = createIcon(
  "StarIcon",
  <path d="m12 3.2 2.66 5.39 5.95.86-4.3 4.2 1.01 5.93L12 16.78l-5.32 2.8 1.01-5.93-4.3-4.2 5.95-.86L12 3.2Z" />
)

export const StarFilledIcon: React.FC<IconProps> = React.memo(
  ({ size = 16, className, ...props }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <path d="m12 3.2 2.66 5.39 5.95.86-4.3 4.2 1.01 5.93L12 16.78l-5.32 2.8 1.01-5.93-4.3-4.2 5.95-.86L12 3.2Z" />
    </svg>
  )
)
StarFilledIcon.displayName = "StarFilledIcon"

export const LayersIcon = createIcon(
  "LayersIcon",
  <>
    <path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" />
    <path d="m3 12.4 9 4.8 9-4.8" />
    <path d="m3 16.8 9 4.8 9-4.8" />
  </>
)

export const ClockIcon = createIcon(
  "ClockIcon",
  <>
    <circle cx="12" cy="12" r="8.8" />
    <path d="M12 7.2v5l3.3 2" />
  </>
)

export const ChartIcon = createIcon(
  "ChartIcon",
  <>
    <path d="M4 19.5h16" />
    <rect x="5.5" y="11" width="3" height="6" rx="0.8" />
    <rect x="10.5" y="6.5" width="3" height="10.5" rx="0.8" />
    <rect x="15.5" y="9" width="3" height="8" rx="0.8" />
  </>
)

export const SearchIcon = createIcon(
  "SearchIcon",
  <>
    <circle cx="11" cy="11" r="6.8" />
    <path d="m16.2 16.2 3.8 3.8" />
  </>
)

export const PlusIcon = createIcon(
  "PlusIcon",
  <path d="M12 5v14M5 12h14" />
)

export const CloseIcon = createIcon(
  "CloseIcon",
  <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />
)

export const EditIcon = createIcon(
  "EditIcon",
  <>
    <path d="M15.8 4.6a1.9 1.9 0 0 1 2.7 2.7L8.2 17.6 4 18.8l1.2-4.2L15.8 4.6Z" />
    <path d="m14.2 6.2 2.7 2.7" />
  </>
)

export const TrashIcon = createIcon(
  "TrashIcon",
  <>
    <path d="M4.5 6.5h15" />
    <path d="M9.2 6.5V4.8c0-.7.6-1.3 1.3-1.3h3c.7 0 1.3.6 1.3 1.3v1.7" />
    <path d="M6.8 6.5l.8 12.2c.06.95.85 1.7 1.8 1.7h5.2c.95 0 1.74-.75 1.8-1.7l.8-12.2" />
    <path d="M10.2 10.5v5.5M13.8 10.5v5.5" />
  </>
)

export const FolderIcon = createIcon(
  "FolderIcon",
  <path d="M3.5 6.8A1.8 1.8 0 0 1 5.3 5h4l1.9 2.2h7.5a1.8 1.8 0 0 1 1.8 1.8v8.7a1.8 1.8 0 0 1-1.8 1.8H5.3a1.8 1.8 0 0 1-1.8-1.8V6.8Z" />
)

export const LockIcon = createIcon(
  "LockIcon",
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" />
    <path d="M8.2 10.5V7.6a3.8 3.8 0 0 1 7.6 0v2.9" />
  </>
)

export const UnlockIcon = createIcon(
  "UnlockIcon",
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" />
    <path d="M8.2 10.5V7.4a3.8 3.8 0 0 1 7.1-1.8" />
  </>
)

export const CalendarIcon = createIcon(
  "CalendarIcon",
  <>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2.2" />
    <path d="M8 3.2v3.2M16 3.2v3.2M3.5 9.5h17" />
  </>
)

export const ChevronLeftIcon = createIcon(
  "ChevronLeftIcon",
  <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
)

export const ChevronRightIcon = createIcon(
  "ChevronRightIcon",
  <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />
)

export const ChevronDownIcon = createIcon(
  "ChevronDownIcon",
  <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
)

export const DownloadIcon = createIcon(
  "DownloadIcon",
  <>
    <path d="M12 4v11" />
    <path d="m7.5 10.8 4.5 4.5 4.5-4.5" />
    <path d="M4.5 19.5h15" />
  </>
)

export const UploadIcon = createIcon(
  "UploadIcon",
  <>
    <path d="M12 15V4" />
    <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
    <path d="M4.5 19.5h15" />
  </>
)

export const ExternalLinkIcon = createIcon(
  "ExternalLinkIcon",
  <>
    <path d="M14 4.5h5.5V10" />
    <path d="M19.5 4.5 11 13" />
    <path d="M10 6H6.2A1.7 1.7 0 0 0 4.5 7.7v10.1a1.7 1.7 0 0 0 1.7 1.7h10.1a1.7 1.7 0 0 0 1.7-1.7V14" />
  </>
)

export const CheckIcon = createIcon(
  "CheckIcon",
  <path d="m5 12.5 4.5 4.5L19 7.5" />
)

export const CopyCleanIcon = createIcon(
  "CopyCleanIcon",
  <>
    <rect x="8" y="8" width="11.5" height="11.5" rx="2" />
    <path d="M5 15.5H4.8a1.8 1.8 0 0 1-1.8-1.8V5.8A1.8 1.8 0 0 1 4.8 4h7.9a1.8 1.8 0 0 1 1.8 1.8V6" />
  </>
)

export const KeyboardIcon = createIcon(
  "KeyboardIcon",
  <>
    <rect x="3" y="6" width="18" height="12" rx="2.4" />
    <path d="M7 10h.01M10.5 10h.01M14 10h.01M17 10h.01M7.5 14h9" />
  </>
)

export const VolumeIcon = createIcon(
  "VolumeIcon",
  <>
    <path d="M11 5.5 6.8 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.8L11 18.5V5.5Z" />
    <path d="M15.2 8.8a4.5 4.5 0 0 1 0 6.4" />
    <path d="M18 6.4a8 8 0 0 1 0 11.2" />
  </>
)

export const VolumeMutedIcon = createIcon(
  "VolumeMutedIcon",
  <>
    <path d="M11 5.5 6.8 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.8L11 18.5V5.5Z" />
    <path d="m15.5 9.5 5 5M20.5 9.5l-5 5" />
  </>
)

export const ArchiveIcon = createIcon(
  "ArchiveIcon",
  <>
    <rect x="3" y="4.5" width="18" height="4" rx="1.2" />
    <path d="M5 8.5v9.2A1.8 1.8 0 0 0 6.8 19.5h10.4a1.8 1.8 0 0 0 1.8-1.8V8.5" />
    <path d="M9.5 13h5" />
  </>
)
