/* Local SVG icon set (24-grid, 1.75 stroke, currentColor) + BigCommerce & Shopify marks */

function SvgIcon({ children, className = 'icon', ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function IconLink({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </SvgIcon>
  );
}

export function IconPlay({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M7 5v14l11-7z" />
    </SvgIcon>
  );
}

export function IconAlert({ className }) {
  return (
    <SvgIcon className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5" />
      <path d="M12 16.2v.1" />
    </SvgIcon>
  );
}

export function IconWarn({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4" />
      <path d="M12 16.6v.1" />
    </SvgIcon>
  );
}

export function IconCheck({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M20 6 9 17l-5-5" />
    </SvgIcon>
  );
}

export function IconCheckCircle({ className }) {
  return (
    <SvgIcon className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.4 2.4 4.8-5" />
    </SvgIcon>
  );
}

export function IconInfo({ className }) {
  return (
    <SvgIcon className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.8v.1" />
    </SvgIcon>
  );
}

export function IconX({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M18 6 6 18M6 6l12 12" />
    </SvgIcon>
  );
}

export function IconStop({ className }) {
  return (
    <SvgIcon className={className}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </SvgIcon>
  );
}

export function IconArrowLeft({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
    </SvgIcon>
  );
}

export function IconArrowRight({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </SvgIcon>
  );
}

export function IconChevronRight({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="m9 6 6 6-6 6" />
    </SvgIcon>
  );
}

export function IconChevronLeft({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="m15 6-6 6 6 6" />
    </SvgIcon>
  );
}

export function IconChevronsLeft({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="m11 17-5-5 5-5" />
      <path d="m18 17-5-5 5-5" />
    </SvgIcon>
  );
}

export function IconChevronsRight({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="m13 17 5-5-5-5" />
      <path d="m6 17 5-5-5-5" />
    </SvgIcon>
  );
}

export function IconPlus({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M12 5v14M5 12h14" />
    </SvgIcon>
  );
}

export function IconLock({ className }) {
  return (
    <SvgIcon className={className}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </SvgIcon>
  );
}

export function IconRefresh({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
      <path d="M20 20v-4h-4" />
    </SvgIcon>
  );
}

export function IconDownload({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </SvgIcon>
  );
}

export function IconTrash({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </SvgIcon>
  );
}

export function IconExternal({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </SvgIcon>
  );
}

export function IconWifiOff({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M3 3l18 18" />
      <path d="M8.5 16.5a5 5 0 0 1 7 0" />
      <path d="M5 12.5a10 10 0 0 1 4-2.3" />
      <path d="M19 12.5a10 10 0 0 0-3-2" />
      <path d="M12 20h.01" />
    </SvgIcon>
  );
}

export function IconBox({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
      <path d="m3 8 9 5 9-5" />
      <path d="M12 13v8" />
    </SvgIcon>
  );
}

export function IconFolder({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </SvgIcon>
  );
}

export function IconTag({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1" />
    </SvgIcon>
  );
}

export function IconUsers({ className }) {
  return (
    <SvgIcon className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
      <path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </SvgIcon>
  );
}

export function IconReceipt({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6" />
    </SvgIcon>
  );
}

export function IconLayers({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="m12 3 9 5-9 5-9-5z" />
      <path d="m3 13 9 5 9-5" />
    </SvgIcon>
  );
}

export function IconFile({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
      <path d="M14 3v5h5" />
    </SvgIcon>
  );
}

export function IconList({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
    </SvgIcon>
  );
}

export function IconMap({ className }) {
  return (
    <SvgIcon className={className}>
      <path d="M4 6h7M4 12h7M4 18h7" />
      <path d="M15 6h5M15 12h5M15 18h5" />
    </SvgIcon>
  );
}

/* Platform brand marks replacing plain "BC" / "S" letters */
export function BigCommerceMark() {
  return (
    <span className="platform-mark bc" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M20.5 3.5L3.5 20.5H20.5V3.5ZM16.8 11.4L11.2 17H16.8V11.4Z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
}

export function ShopifyMark() {
  return (
    <span className="platform-mark sf" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true">
        <path
          d="M9.5 6.8V5.9a2.5 2.5 0 0 1 5 0v.9"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6.4 7.2h11.2l1.2 12.2a1.2 1.2 0 0 1-1.2 1.3H6.4a1.2 1.2 0 0 1-1.2-1.3L6.4 7.2Zm7.4 4.1c-.4-.3-.95-.46-1.6-.46-1.25 0-2.13.69-2.13 1.72 0 .93.66 1.46 1.83 1.83.8.25 1.07.47 1.07.84 0 .45-.42.73-1.08.73-.68 0-1.28-.24-1.76-.58l-.52 1.15c.54.39 1.35.65 2.22.65 1.44 0 2.38-.72 2.38-1.85 0-.96-.58-1.52-1.83-1.91-.8-.25-1.07-.45-1.07-.81 0-.37.36-.62.93-.62.55 0 1.02.16 1.37.39l.49-1.05Z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
}

const MODULE_ICON_MAP = {
  brands: IconTag,
  categories: IconFolder,
  products: IconBox,
  product_variants: IconLayers,
  product_media: IconBox,
  inventory: IconLayers,
  customers: IconUsers,
  customer_addresses: IconUsers,
  customer_groups: IconUsers,
  store_credit: IconReceipt,
  gift_cards: IconTag,
  orders: IconReceipt,
  transactions: IconReceipt,
  fulfillments: IconBox,
  refunds: IconReceipt,
  pages: IconFile,
  blogs: IconFile,
  navigation: IconList,
  redirects: IconLink,
  discounts: IconTag,
};

export function ModuleIcon({ moduleKey, className }) {
  const Component = MODULE_ICON_MAP[moduleKey] || IconBox;
  return <Component className={className} />;
}
