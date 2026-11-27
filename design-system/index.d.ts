/** Material Symbols Rounded (filled) names — any symbol in assets/Icons — plus the legacy names mapped through Icon.aliases. */
export type IconName = string & {} |
  | 'dashboard-square-01'
  | 'user-group'
  | 'warehouse'
  | 'dollar-square'
  | 'container'
  | 'chart-03'
  | 'settings-01'
  | 'arrow-down-01'
  | 'sidebar-collapse'
  | 'sidebar-expand'
  | 'square-plus'
  | 'full-screen'
  | 'bell-02'
  | 'chevron-down'
  | 'search' | 'filter-funnel-02' | 'compact-rows' | 'columns' | 'upload' | 'download' | 'chevron-down-thin'
  | 'package' | 'ruler' | 'award-05' | 'more-horizontal' | 'chevron-left' | 'chevron-right'
  | 'cancel-01' | 'tick' | 'minus' | 'image-placeholder' | 'view' | 'edit' | 'delete'
  | 'expand-collapsed' | 'expand-expanded' | 'copy' | 'ellipsis'
  | 'stat-document' | 'stat-money' | 'stat-inventory' | 'stat-clock'
  | 'search-global' | 'input-chevron' | 'calendar' | 'arrow-left-02' | 'autorenew' | 'folder-check' | 'send' | 'upload-tray' | 'file-article' | 'close-small'
  | 'doc-pdf' | 'doc-sheet' | 'doc-text' | 'doc-image' | 'doc-file' | 'm-view' | 'm-download' | 'm-expand' | 'm-add' | 'm-remove' | 'mode-sea' | 'mode-air' | 'mode-road' | 'sec-route'
  | 'm-check-circle' | 'm-warning' | 'm-error' | 'm-check' | 'm-close' | 'm-schedule' | 'm-pending' | 'm-bookmark' | 'm-history';

export interface NavLeaf {
  /** Unique id; compared with activeId. */
  id: string;
  label: string;
}

export interface NavEntry {
  id: string;
  label: string;
  icon: IconName;
  /** Sub items. When present the entry becomes an expandable group. */
  children?: NavLeaf[];
}

export interface NavSection {
  id?: string;
  /** Rendered uppercase. Hidden in the collapsed rail. */
  label?: string;
  items: NavEntry[];
}

export interface SidebarProps {
  sections: NavSection[];
  /** Controlled id of the selected entry or sub item. */
  activeId?: string;
  defaultActiveId?: string;
  onSelect?: (id: string) => void;
  /** Controlled collapsed state (48px rail). */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Controlled list of open group ids. Defaults to the group holding the active sub item. */
  openIds?: string[];
  defaultOpenIds?: string[];
  onOpenChange?: (ids: string[]) => void;
  /** Accessible name of the <nav>. Default "Main". */
  ariaLabel?: string;
  className?: string;
}

export interface NavItemProps {
  icon?: IconName;
  label: string;
  /** Selected, or the group that holds the selected sub item. Shows the accent border, gradient and selection indicator. */
  active?: boolean;
  /** Has sub items: shows the chevron. */
  expandable?: boolean;
  /** Group is open: chevron points up. */
  open?: boolean;
  /** Render as a 32px icon-only rail square; label becomes the tooltip and accessible name. */
  collapsed?: boolean;
  /** Default true. Set false to hide the left-edge indicator on an active item. */
  showIndicator?: boolean;
  onClick?: () => void;
  onMouseEnter?: (e: unknown) => void;
  onMouseLeave?: (e: unknown) => void;
  onFocus?: (e: unknown) => void;
  onBlur?: (e: unknown) => void;
  className?: string;
}

export interface NavFlyoutProps {
  /** Module name shown as the panel header. */
  label: string;
  /** Sub items. Omit for a name-only flyout. */
  items?: NavLeaf[];
  activeId?: string;
  onSelect?: (id: string) => void;
  /** Viewport y of the hovered icon's centre (Sidebar passes this). */
  anchorCenter?: number;
  /** Viewport x of the rail's right edge (Sidebar passes this). */
  anchorRight?: number;
  /** Render in flow, for documentation. */
  static?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
}

export interface NavSubItemProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export interface NavSectionLabelProps {
  children: string;
  className?: string;
}

export interface SidebarHeaderProps {
  /** Rail version: logo mark, divider, expand button. */
  collapsed?: boolean;
  onToggle?: () => void;
}

export interface SelectionIndicatorProps {
  /** Render in flow instead of pinned to the parent's left edge (for documentation). */
  static?: boolean;
  className?: string;
}

export interface IconProps {
  /** Material Symbol name, e.g. 'history', 'arrow_back' (legacy names resolve through Icon.aliases). */
  name: IconName;
  /** 16 (tags, small buttons) · 18 (buttons) · 20 (menus, lists, stat cards) · 40 (empty states). */
  size?: 16 | 18 | 20 | 40 | 'md' | 'lg';
  /** Give a label only when the icon stands alone and carries meaning. */
  label?: string;
  className?: string;
}

export interface LogoProps {
  /** "full" = mark + wordmark (expanded header), "mark" = 36px mark (rail). */
  variant?: 'full' | 'mark';
  label?: string;
  className?: string;
}

/* ---------- Top bar ---------- */

/** Workspace roles with a shipped icon (assets/Workspaces). */
export type WorkspaceRole = 'admin' | 'importer' | 'exporter' | 'clearance-agent';

export interface WorkspaceTagProps {
  /** Picks the role icon and the default name. */
  role?: WorkspaceRole;
  /** Overrides the role's default label. */
  name?: string;
  /** Custom square image for a role this system does not ship; cover-fit at 26px. */
  logoSrc?: string;
  className?: string;
}

export interface ActionButtonProps {
  label: string;
  /** Icon in the tinted tile. Default "square-plus". */
  icon?: IconName;
  /** Default true: shows the chevron and menu ARIA. */
  menu?: boolean;
  open?: boolean;
  onClick?: () => void;
  className?: string;
}

export interface IconButtonProps {
  icon: IconName;
  /** Accessible name and tooltip. Required. */
  label: string;
  onClick?: () => void;
  className?: string;
}

export interface AvatarProps {
  src?: string;
  /** Used for the initials fallback. */
  name?: string;
  className?: string;
}

export interface UserMenuProps {
  name: string;
  role?: string;
  avatarSrc?: string;
  open?: boolean;
  onClick?: () => void;
  className?: string;
}

export interface TenantContext { name: string; logo?: string; branches?: (string | { value: string; label: string })[]; branch?: string; onBranchChange?: (branch: string) => void; /** Role badge text. */ role?: string; }
export interface TopBarProps {
  /** GlobalSearch at the far left. */
  search?: boolean | GlobalSearchProps;
  /** Tenant name + logo, branch selector, role badge (rules §9). */
  tenant?: TenantContext;
  workspace?: WorkspaceTagProps;
  /** Quick Create menu (rules §7.4). */
  quickCreate?: QuickCreateProps;
  action?: ActionButtonProps;
  /** Icon buttons (tooltip + aria-label from label). */
  iconActions?: (IconButtonProps & { id?: string })[];
  /** Bell with a red count (max "9+", hidden at 0). */
  notifications?: { count?: number; onClick?: () => void };
  user?: UserMenuProps;
  start?: unknown;
  end?: unknown;
  className?: string;
}

/* ---------- Content area (Products screen) ---------- */

export interface BreadcrumbItem { label: string; href?: string; onClick?: () => void; }
export interface BreadcrumbProps { items: BreadcrumbItem[]; className?: string; }

export interface PageHeaderProps {
  breadcrumb?: BreadcrumbItem[];
  title: string;
  /** 'list' = variant A (no back); 'detail' = variant B. Defaults to B when back / onBack / backHref is set. */
  variant?: 'list' | 'detail';
  /** Status badge after the title (variant B). */
  status?: Status | StatusBadgeProps | unknown;
  /** Activity button first in the action row: secondary-outline, history icon, badge with new entries (hidden at 0). */
  activity?: { count?: number; onClick?: () => void; label?: string };
  /** Order: danger-soft → secondary-outline → primary. Max 1 primary + 2 secondary. */
  actions?: unknown;
  /** Extra actions in a more_vert overflow menu. */
  overflow?: RowAction[];
  onOverflowSelect?: (id: string) => void;
  /** Filled info icon after the title with this tooltip (instead of a supporting line). */
  info?: string;
  /** Show the back button (variant B). It goes one level up the breadcrumb. */
  back?: boolean;
  onBack?: (e?: unknown) => void;
  backHref?: string;
  backFallback?: string;
  backLabel?: string;
  sticky?: boolean;
  className?: string;
}

export interface ButtonProps {
  label?: string;
  /** Rules §2. 'secondary' / 'outline' are legacy names for secondary-outline. 'toolbar' = table toolbar toggles only. */
  variant?: 'primary' | 'secondary-outline' | 'danger-soft' | 'success-soft' | 'danger' | 'on-dark' | 'banner-action' | 'ghost' | 'toolbar' | 'secondary' | 'outline';
  /** sm 32px · md 36px (default). */
  size?: 'sm' | 'md';
  /** Material Symbol, rendered filled. */
  icon?: IconName;
  /** Icon only: label becomes the aria-label and tooltip. */
  iconOnly?: boolean;
  /** Spinner replaces the icon, width kept, aria-busy, clicks ignored. */
  loading?: boolean;
  disabled?: boolean;
  /** Tooltip explaining why the button is disabled. */
  disabledReason?: string;
  tooltip?: string;
  /** Count badge (e.g. new activity). */
  badge?: number;
  /** Adds expand_more and menu ARIA. */
  menu?: boolean;
  open?: boolean;
  /** Toolbar toggles only (Compact). */
  pressed?: boolean;
  type?: 'button' | 'submit';
  ariaLabel?: string;
  onClick?: (e: MouseEvent) => void;
  className?: string;
}

export interface StatCardProps { /** Required by the rules — a stat card without an icon is not valid. */ icon: IconName; label: string; value: string | number; className?: string; }
export interface StatGroupProps { items: (StatCardProps & { id?: string })[]; className?: string; }

export interface SearchFieldProps {
  value?: string;
  defaultValue?: string;
  onChange?: (text: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  /** CSS width; default token search-width (317px). */
  width?: string | number;
  className?: string;
}

export interface TabItem { id: string; label: string; count?: number; }
export interface TabsProps { items: TabItem[]; value: string; onChange?: (id: string) => void; ariaLabel?: string; className?: string; }

export type TagColor = 'green' | 'blue' | 'orange' | 'purple' | 'amber' | 'brown' | 'navy' | 'pink' | 'teal';
export interface TagProps {
  label: string;
  /** Coloured tags are always outline; 'gray' (= 'neutral') is the only solid tag. */
  variant?: 'outline' | 'gray' | 'neutral';
  color?: TagColor;
  /** Makes the tag a button (hover neutral-200 / neutral-900). */
  onClick?: () => void;
  /** White 15% count on dark surfaces. */
  onDark?: boolean;
  /** Old value in an activity change row. */
  struck?: boolean;
  className?: string;
}
export interface TagListProps {
  /** Strings render as grey tags. */
  items: (string | TagProps)[];
  variant?: TagProps['variant'];
  /** Show at most N; the rest collapse into a grey +N tag with a tooltip (tables: 2). */
  max?: number;
  nowrap?: boolean;
  stack?: boolean;
  className?: string;
}

export type Status = 'active' | 'registered' | 'inactive' | 'pending' | 'draft' | 'suspended' | 'archived' | 'enabled' | 'disabled' | 'overdue' | 'paid';
export interface StatusBadgeProps { status: Status; label?: string; /** Override the semantic tone. */ tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral'; className?: string; }

export interface CheckboxProps { checked?: boolean; indeterminate?: boolean; disabled?: boolean; label?: string; ariaLabel?: string; onChange?: (checked: boolean) => void; className?: string; }
export interface ToggleProps { checked: boolean; onChange?: (checked: boolean) => void; label: string; disabled?: boolean; className?: string; }

export interface SelectOption { value: string | number; label: string; }
export interface SelectProps { value: string | number; options: (SelectOption | string | number)[]; onChange?: (value: string) => void; ariaLabel?: string; block?: boolean; className?: string; }

export interface SortInputProps { value?: number | string; defaultValue?: number | string; onChange?: (value: string) => void; ariaLabel?: string; className?: string; }
export interface RowAction { id: string; label?: string; icon?: IconName; danger?: boolean; disabled?: boolean; separator?: boolean; onSelect?: () => void; }
export interface ActionMenuProps { actions?: RowAction[]; onSelect?: (id: string) => void; onClose?: (refocus: boolean) => void; label?: string; static?: boolean; className?: string; }
export interface RowActionsButtonProps {
  /** Default: View, Edit, Delete. */
  actions?: RowAction[];
  onAction?: (id: string) => void;
  /** "hover" (default) also opens on click and keyboard; "click" opens on click/keyboard only. */
  trigger?: 'hover' | 'click';
  onClick?: () => void;
  label?: string;
  className?: string;
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  sizeLabel?: string;
  className?: string;
}

export type ColumnType = 'text' | 'number' | 'link' | 'flag' | 'bank' | 'media' | 'tags' | 'chips' | 'stack' | 'status' | 'sort' | 'actions';
export interface DataColumn<Row = any> {
  id: string;
  label: string;
  type?: ColumnType;
  /** Responsive priority (rules §5.4): identifier and actions are always high. */
  priority?: 'high' | 'medium' | 'low';
  minWidth?: number;
  /** Identifier = start, actions = end by default. */
  sticky?: 'start' | 'end' | 'none';
  /** Tags shown before "+N" (default 2). */
  maxTags?: number;
  /** `status` columns: also render the row-actions button. */
  actions?: boolean;
  width?: number | string;
  align?: 'left' | 'right';
  /** `link` columns: where the identifier goes, or a click handler, and a copy callback. */
  href?: (row: Row) => string;
  onOpen?: (row: Row, event: unknown) => void;
  onCopy?: (row: Row, text: string) => void;
  /** Cannot be hidden in the Columns panel. */
  locked?: boolean;
  accessor?: (row: Row) => unknown;
  render?: (row: Row, value: unknown) => unknown;
  /** Click-to-edit cell (InlineEdit); reports through onCellChange. */
  editable?: boolean | ((row: Row) => boolean);
}
/** media cells expect { title, src? }; tags cells expect TagProps[]; chips/stack cells expect string[]; status cells expect a Status or { status, label?, tags?: TagProps[] }; flag cells expect FlagNameProps or a string; link cells a string. */
export interface DataTableProps<Row = any> {
  columns: DataColumn<Row>[];
  rows: Row[];
  getRowId?: (row: Row) => string;
  selectable?: boolean;
  selected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  density?: 'default' | 'single' | 'compact';
  /** Expandable rows: return the tray content (usually a DetailTable). */
  renderExpanded?: (row: Row) => unknown;
  isRowExpandable?: (row: Row) => boolean;
  expanded?: string[];
  defaultExpanded?: string[];
  onExpandedChange?: (ids: string[]) => void;
  singleExpand?: boolean;
  /** { columnId: false } hides a column. */
  visibleColumns?: Record<string, boolean>;
  /** Actions in each row's menu; default View, Edit, Delete. */
  rowActions?: RowAction[];
  onRowAction?: (row: Row, actionId: string) => void;
  onCellChange?: (row: Row, columnId: string, value: unknown) => void;
  emptyText?: string;
  /** First column stays visible while scrolling sideways. */
  stickyFirst?: boolean;
  /** Dark total row. */
  totals?: { label?: string; values: Record<string, unknown> };
  /** Skeleton rows instead of data. */
  loading?: boolean;
  loadingRows?: number;
  className?: string;
}

export interface FilterOption { value: string; label: string; color?: TagColor; /** ISO country code: shows a flag. */ flag?: string; count?: number; }
export interface FilterDef<Row = any> {
  id: string; label: string;
  /** 'daterange' value is [startISO, endISO]; rows match on accessor/row[id] as a YYYY-MM-DD string. */
  type?: 'checkbox' | 'tags' | 'select' | 'daterange';
  options?: FilterOption[]; placeholder?: string; accessor?: (row: Row) => unknown;
  /** Show inline in the collapsed toolbar. Default: the first `quickCount` (3) filters. */
  quick?: boolean;
  /** Single choice for a checkbox/tags filter. */
  single?: boolean;
  /** Leading icon in the chip, e.g. 'calendar'. */
  icon?: IconName | string;
}
export type FilterValue = Record<string, string[]>;

export interface DataTableCardProps<Row = any> {
  columns: DataColumn<Row>[];
  rows: Row[];
  tabs?: (TabItem & { filter?: (row: Row) => boolean })[];
  defaultTab?: string;
  filters?: FilterDef<Row>[];
  /** Filters shown inline before More filters (default 3; or set `quick` per filter). */
  quickFilters?: number;
  pageSize?: number;
  defaultDensity?: 'default' | 'single' | 'compact';
  getRowId?: (row: Row) => string;
  renderExpanded?: (row: Row) => unknown;
  isRowExpandable?: (row: Row) => boolean;
  defaultExpanded?: string[];
  singleExpand?: boolean;
  defaultVisibleColumns?: Record<string, boolean>;
  selectable?: boolean;
  searchPlaceholder?: string;
  rowActions?: RowAction[];
  onRowAction?: (row: Row, actionId: string) => void;
  onCellChange?: (row: Row, columnId: string, value: string) => void;
  emptyText?: string;
  /** Keep panels inside the card instead of the viewport. */
  containPanels?: boolean;
  ariaLabel?: string;
  className?: string;
}

export interface SidePanelProps { open?: boolean; onClose?: () => void; title: string; footer?: unknown; children?: unknown; contained?: boolean; static?: boolean; className?: string; }
export interface FilterBarProps {
  filters: FilterDef[]; value?: FilterValue; onChange?: (value: FilterValue) => void;
  /** How many filters show before More filters (when no filter sets `quick`). Default 3. */
  quickCount?: number; defaultExpanded?: boolean;
  /** false hides the search field. */
  search?: boolean; searchValue?: string; searchPlaceholder?: string; onSearch?: (q: string) => void;
  /** Right-side controls (Compact, Columns…). */
  tools?: React.ReactNode; className?: string;
}
export interface FilterDropdownProps { filter: FilterDef; value?: string[]; onChange?: (value: string[]) => void; }
/** @deprecated Tables use FilterBar; keep the drawer only for very long, rarely used criteria sets. */
export interface FilterPanelProps { open?: boolean; onClose?: () => void; filters: FilterDef[]; value?: FilterValue; onApply?: (value: FilterValue) => void; onReset?: () => void; tagVariant?: 'outline' | 'fill'; title?: string; contained?: boolean; static?: boolean; }
export interface ColumnsPanelProps { open?: boolean; onClose?: () => void; columns: DataColumn[]; visible?: Record<string, boolean>; onChange?: (visible: Record<string, boolean>) => void; title?: string; contained?: boolean; static?: boolean; }

/* ---------- Home: Module Quick Access ---------- */

export interface QuickWidgetData { id: string; value: string | number; label: string; description?: string; }
export interface QuickWidgetProps { value: string | number; label: string; onRemove?: () => void; className?: string; }
export interface AddWidgetTileProps { onClick?: () => void; label?: string; className?: string; }
export interface WelcomeBannerProps {
  title: string;
  subtitle?: string;
  /** The user's chosen widgets, in order. */
  widgets?: QuickWidgetData[];
  /** Default 2, as designed. */
  maxWidgets?: number;
  /** Shows remove buttons and the Add widget slot. */
  editable?: boolean;
  onAddWidget?: () => void;
  onRemoveWidget?: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}
export interface WidgetPickerProps {
  open?: boolean;
  onClose?: () => void;
  available: QuickWidgetData[];
  selected: string[];
  onChange?: (ids: string[]) => void;
  max?: number;
  title?: string;
  contained?: boolean;
  static?: boolean;
}

/** Filled MDI glyphs in assets/Modules; any IconName also works. */
export type ModuleIconName = 'account-cog' | 'package-variant-closed' | 'store' | 'warehouse-solid' | 'account-group' | 'file-document' | 'truck-delivery' | 'package-down' | 'bank-transfer' | 'receipt-text' | 'cash-multiple' | 'chart-box' | 'clipboard-list' | 'cog';
export interface ModuleCardProps { id?: string; icon: ModuleIconName | IconName; title: string; description?: string; href?: string; onClick?: () => void; className?: string; }
export interface ModuleSectionProps { id?: string; title: string; description?: string; modules: ModuleCardProps[]; onOpen?: (module: ModuleCardProps) => void; className?: string; }
export interface QuickAccessProps { sections: ModuleSectionProps[]; onOpen?: (module: ModuleCardProps) => void; className?: string; }

/* ---------- Expandable table (Proforma Invoice) ---------- */
export interface CopyTextProps { value: string; copyValue?: string; href?: string; onOpen?: (event: unknown) => void; onCopy?: (text: string) => void; className?: string; }
export interface FlagNameProps { label: string; /** ISO 3166-1 alpha-2 country code, e.g. 'ae' — shows the real flag. */ code?: string; /** Your own flag image URL (overrides the built-in flag). */ flag?: string; /** Overrides the country name derived from the code. */ country?: string; className?: string; }
export interface FlagProps { /** ISO alpha-2 code ('ae', 'GB') or a region in Flag.codes ('eu', 'gb-eng'). */ code?: string; size?: number; src?: string; country?: string; /** Hide from screen readers when the name is shown next to it. */ decorative?: boolean; className?: string; }
export interface DetailColumn<Row = any> {
  id: string;
  label: string;
  type?: 'text' | 'chip' | 'product';
  align?: 'left' | 'right';
  /** Print only on the first row of each row.group. */
  grouped?: boolean;
  width?: number | string;
  accessor?: (row: Row) => unknown;
  render?: (row: Row, value: unknown) => unknown;
}
/** product cells expect { label, grade? }. */
export interface DetailTableProps<Row = any> {
  columns: DetailColumn<Row>[];
  rows: (Row & { id?: string; group?: string | number })[];
  total?: { label?: string; values: Record<string, string> };
  ariaLabel?: string;
  className?: string;
}

/* ---------- Forms (Add PI) ---------- */
export interface FormHeaderProps { title: string; description?: string; /** Back arrow, on by default; false hides it (form inside a dialog). */ back?: boolean; /** Default: history.back(). */ onBack?: (e?: unknown) => void; backHref?: string; /** URL when there is no history. */ backFallback?: string; backLabel?: string; sticky?: boolean; actions?: unknown; className?: string; }
export type SectionIconName = 'document' | 'calendar' | 'assignment' | 'person' | 'company' | 'location' | 'shipping' | 'vessel' | 'inventory' | 'payments' | 'bank' | 'notes' | 'attachment' | 'info' | 'route';
export interface FormSectionProps { /** strip (default) or the earlier lime-number card. */ variant?: 'strip' | 'card'; /** Topic icon (20px white, no circle): a section icon ('shipping', 'bank', 'document' …), a Modules name or an IconName. */ icon?: SectionIconName | string; number?: number | string; title: string; /** Small chip after the title: 'Auto-filled', '3 to fill'. */ badge?: string; /** White 15% count badge on the strip. */ count?: number; /** 'todo' = lime chip. */ badgeTone?: 'todo'; actions?: unknown; footer?: unknown; /** No line under the heading. */ plain?: boolean; id?: string; children?: unknown; className?: string; }
export interface FormGroupProps { caption?: string; children?: unknown; className?: string; }
export interface FormGridProps { /** Two wide columns for TextAreas. */ long?: boolean; /** Leave at 4 — fewer fields keep their width. */ columns?: 1 | 2 | 3 | 4; children?: unknown; className?: string; }
export interface FieldProps { label: string; required?: boolean; /** e.g. "(Start)" */ qualifier?: string; hint?: string; error?: string;
  /** Value supplied by the system (pre-filled form): filled gray, read-only. */ prefilled?: boolean; /** Show an Edit link (on hover) that unlocks a prefilled field. */ unlockable?: boolean; onUnlock?: () => void;
  /** The user must fill this one: lime highlight + "To fill" badge. */ toFill?: boolean; /** Pass true once it has a value: highlight and badge go away. */ done?: boolean; toFillLabel?: string; /** Columns to span inside a FormGrid. */ span?: number; id?: string; /** Exactly one Levotrade control. */ children: unknown; className?: string; }
/** Props every control accepts (Field fills id / required / invalid / describedBy). */
export interface ControlBaseProps { id?: string; name?: string; disabled?: boolean; required?: boolean; readOnly?: boolean; invalid?: boolean; describedBy?: string; ariaLabel?: string; autoComplete?: string; className?: string; }
export interface TextInputProps extends ControlBaseProps { value?: string; defaultValue?: string; placeholder?: string; type?: 'text' | 'number' | 'email' | 'tel' | 'url' | 'password'; inputMode?: string; min?: number; max?: number; step?: number; icon?: IconName; onChange?: (value: string, event: unknown) => void; }
export interface SelectOption { value: string; label: string; }
export interface SelectInputProps extends ControlBaseProps { options: (string | SelectOption)[]; value?: string; defaultValue?: string; placeholder?: string; onChange?: (value: string, event: unknown) => void; }
/** Values are ISO yyyy-mm-dd. */
/** Legacy name — renders DatePicker. */
export interface DateInputProps extends DatePickerProps {}
export interface PrefixInputProps extends TextInputProps { prefixOptions: (string | SelectOption)[]; prefixValue?: string; prefixDefaultValue?: string; prefixLabel?: string; onPrefixChange?: (value: string) => void; }
export interface TextAreaProps extends ControlBaseProps { value?: string; defaultValue?: string; placeholder?: string; rows?: number; height?: number | string; onChange?: (value: string, event: unknown) => void; }
export interface CheckboxFieldProps { label: string; description?: string; checked?: boolean; defaultChecked?: boolean; disabled?: boolean; id?: string; onChange?: (checked: boolean) => void; className?: string; }
export interface FileDropzoneProps { title?: string; caption?: string; buttonLabel?: string; accept?: string; multiple?: boolean; disabled?: boolean; onFiles?: (files: File[]) => void; className?: string; }
export interface FileItem { id?: string; name: string; /** Bytes (formatted) or a ready string. */ size?: number | string; }
export interface FileChipProps extends FileItem { onRemove?: () => void; className?: string; }
export interface UploadFile extends FileItem { status?: 'uploading' | 'done' | 'error'; progress?: number; error?: string; }
export interface FileListProps { files: UploadFile[]; columns?: number; onRemove?: (file: UploadFile, index: number) => void; onRetry?: (file: UploadFile, index: number) => void; className?: string; }
export interface FormSubpanelProps { title?: string; description?: string; actions?: unknown; children?: unknown; className?: string; }
export interface EditableColumn<Row = any> { id: string; label: string; editable?: boolean; /** Lime highlight on empty inputs + dot in the header. */ toFill?: boolean; type?: 'text' | 'number'; required?: boolean; placeholder?: string; width?: number | string; compute?: (row: Row) => unknown; format?: (value: unknown, row: Row) => unknown; }
export interface EditableTableProps<Row = any> { columns: EditableColumn<Row>[]; rows: Row[]; onChange?: (rows: Row[]) => void; ariaLabel?: string; className?: string; }
export interface EmptyStateProps { title: string; description?: string; /** 40px filled icon. */ icon?: IconName; /** Primary action: a Button or its props. */ action?: unknown; compact?: boolean; className?: string; }
export interface NoResultsProps { query?: string; description?: string; clearLabel?: string; onClear?: () => void; className?: string; }
export interface PermissionDeniedProps { title?: string; description?: string; /** Who to ask. */ contact?: string; action?: unknown; compact?: boolean; className?: string; }
export interface FormActionsProps { sticky?: boolean; children?: unknown; className?: string; }

/* ---------- Global search (top bar) ---------- */
export interface GlobalSearchItem { id: string; title: string; subtitle?: string; meta?: string; /** Modules name (e.g. 'file-document') or IconName. */ icon?: string; href?: string; onSelect?: (item: GlobalSearchItem) => void; }
export interface GlobalSearchGroup { id?: string; label: string; items: GlobalSearchItem[]; }
export interface GlobalSearchProps {
  placeholder?: string;
  label?: string;
  value?: string;
  defaultValue?: string;
  /** Omit to hide the dropdown; [] shows "No results". */
  results?: GlobalSearchGroup[];
  loading?: boolean;
  onChange?: (query: string) => void;
  onSelect?: (item: GlobalSearchItem) => void;
  /** Adds "See all results"; Enter with nothing highlighted calls it. */
  onSubmit?: (query: string) => void;
  /** Ctrl/⌘+K and "/" focus this field (default true). */
  shortcut?: boolean;
  showShortcut?: boolean;
  width?: number | string;
  className?: string;
}

/* ---------- Pakistani banks ---------- */
export type BankType = 'public' | 'specialized' | 'private' | 'digital' | 'foreign' | 'microfinance' | 'wallet' | 'other';
export interface Bank { id: string; name: string; short: string; type: BankType; aliases: string[]; }
/** Matches an id, short code or any common spelling of a bank name. */
export declare function findBank(query: string): Bank | null;
/** Register official logo files once: { hbl: '/brand/banks/hbl.svg' }. */
export declare function registerBankLogos(map: Record<string, string>): void;
export interface BankNameProps { /** id, short code or name in any spelling. */ bank: string; /** Shown instead of the short name. */ name?: string; /** Show the full legal name. */ full?: boolean; detail?: string; /** One-off logo URL. */ logo?: string; className?: string; }
export interface BankLogoProps { bank?: string | Bank; name?: string; size?: number; src?: string; decorative?: boolean; className?: string; }
export interface BankSelectProps extends ControlBaseProps { value?: string; defaultValue?: string; placeholder?: string; /** Limit to these bank ids. */ banks?: string[]; onChange?: (id: string, bank: Bank | null) => void; }

/* ---------- Detail pages ---------- */
export interface RecordSummaryProps {
  /** Record name. */
  title: unknown;
  /** Outline tags (coloured tags are never solid). */
  tags?: (string | TagProps)[];
  status?: Status | StatusBadgeProps;
  statuses?: (Status | StatusBadgeProps)[];
  /** Meta items, split by dots; { label, flag } puts a country flag first. */
  meta?: (unknown | { label: unknown; flag?: string })[];
  /** "Last updated 16:04 by …" (12px muted, left of the Activity button). */
  updated?: string;
  /** Activity button top-right (sm, history, badge). Only when the record tracks activity. */
  activity?: { count?: number; onClick?: () => void };
  /** 4–8 key-fact tiles; a field shown here is not repeated below. */
  facts?: { id?: string; label: string; value?: unknown; unit?: string; flag?: string; bank?: boolean | string }[];
  /** Legacy name for facts. */
  stats?: RecordSummaryProps['facts'];
  /** Route map shown left of the KPI tiles (RouteMap). */
  map?: unknown;
  /** No gradient wash / lime border (secondary summaries). */
  plain?: boolean;
  className?: string;
}
/** Same props as FormSection; always the green strip. */
export type DetailSectionProps = FormSectionProps;
export interface DetailItemProps {
  label: unknown;
  value?: unknown;
  children?: unknown;
  /** ISO country code: flag before the value. */
  flag?: string;
  /** true (use value) or a bank id/name: logo + name. */
  bank?: boolean | string;
  span?: number;
  /** Shown when empty (default "—"). */
  placeholder?: string;
  className?: string;
}
export interface DetailGridProps { items?: (DetailItemProps & { id?: string })[]; columns?: number; children?: unknown; className?: string; }
export type DocumentType = 'pdf' | 'sheet' | 'text' | 'image' | 'file';
export interface DocumentCardProps {
  name: string;
  /** Bytes or preformatted text. */
  size?: number | string;
  date?: string;
  /** Detected from the extension when omitted. */
  type?: DocumentType;
  /** First-page image; otherwise a drawn page. */
  thumbnail?: string;
  onPreview?: (e: unknown) => void;
  previewHref?: string;
  onDownload?: (e: unknown) => void;
  /** Download link. */
  href?: string;
  id?: string;
  className?: string;
}
export interface DocumentGridProps {
  documents: DocumentCardProps[];
  columns?: number;
  onPreview?: (doc: DocumentCardProps, index: number) => void;
  onDownload?: (doc: DocumentCardProps, index: number) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}
export interface RouteEnd { name: unknown; caption?: string; flag?: string; }
export interface RouteSummaryProps { origin: RouteEnd; destination: RouteEnd; mode?: string; modeType?: 'sea' | 'air' | 'road'; ariaLabel?: string; className?: string; }
export interface MapPoint { name?: string; caption?: string; /** % of the map width. */ x: number; /** % of the map height. */ y: number; labelSide?: 'above' | 'below'; }
export interface RouteMapProps {
  origin: MapPoint;
  destination: MapPoint;
  /** Drawn under the route: SVG, image or a live map element. */
  basemap?: unknown;
  labels?: { text: string; x: number; y: number; kind?: 'country' | 'water' }[];
  title?: string;
  /** Curve amount (default 0.18). */
  bend?: number;
  height?: number | string;
  onViewMap?: () => void;
  mapHref?: string;
  viewLabel?: string;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  /** Built-in zoom + drag (default true). */
  zoomable?: boolean;
  maxZoom?: number;
  /** Expand icon opens the map large in a Modal (default true). */
  expandable?: boolean;
  iconOnly?: boolean;
  modalHeight?: number;
  modalContained?: boolean;
  className?: string;
}

/* ---------- Feedback ---------- */
export type Tone = 'info' | 'success' | 'warning' | 'danger';
export interface AlertProps { tone?: Tone; title?: unknown; description?: unknown; children?: unknown; actions?: unknown; onClose?: () => void; banner?: boolean; icon?: IconName; role?: string; className?: string; }
export interface ErrorSummaryItem { id: string; label?: string; message: string; }
export interface ErrorSummaryProps { errors: ErrorSummaryItem[]; title?: string; autoFocus?: boolean; className?: string; }
export interface ToastOptions { id?: string; tone?: Tone; title: unknown; description?: unknown; action?: { label: string; onClick?: () => void }; /** ms; 0 = until closed. */ duration?: number; }
export interface ToastProps extends ToastOptions { onClose?: () => void; className?: string; }
export interface ToasterProps { contained?: boolean; className?: string; }
export declare const toast: ((opts: ToastOptions | string) => string) & { success(o: Omit<ToastOptions, 'tone'> | string): string; danger(o: Omit<ToastOptions, 'tone'> | string): string; warning(o: Omit<ToastOptions, 'tone'> | string): string; info(o: Omit<ToastOptions, 'tone'> | string): string; dismiss(id?: string): void; };
export interface SpinnerProps { size?: number; label?: string; className?: string; }
export interface ProgressBarProps { value?: number; max?: number; label?: string; ariaLabel?: string; showValue?: boolean; valueText?: string; tone?: 'primary' | 'success' | 'danger' | 'accent'; indeterminate?: boolean; className?: string; }
export interface SkeletonProps { width?: number | string; height?: number | string; radius?: number | string; circle?: boolean; lines?: number; className?: string; }

/* ---------- Overlays ---------- */
export interface ModalProps { open: boolean; /** Called with 'close' | 'cancel' | 'esc' | 'discard'. The overlay never closes the modal. */ onClose?: (how?: string) => void; title: unknown; /** Supporting line, 13/20, max 2 lines. */ description?: unknown; icon?: IconName; tone?: 'primary' | 'danger'; /** sm 480 · md 640 · lg 800 (xl 1040 for media). */ size?: 'sm' | 'md' | 'lg' | 'xl'; /** Unsaved changes → ask "Discard changes?" before closing. */ dirty?: boolean; /** Multi-step: back arrow top-left. */ onBack?: () => void; /** Esc follows the ✕ path (open decision). */ closeOnEsc?: boolean; /** Footer shortcut: Cancel (ghost) … */ onCancel?: boolean | (() => void); cancelLabel?: string; /** … then the primary button. */ primary?: ButtonProps; /** Submitting: primary loading, closing blocked. */ loading?: boolean; /** Error inside the modal. */ error?: unknown; footer?: unknown; children?: unknown; dismissible?: boolean; initialFocus?: { current: unknown }; contained?: boolean; role?: 'dialog' | 'alertdialog'; id?: string; className?: string; }
export interface ConfirmDialogProps { open: boolean; title: unknown; description?: unknown; tone?: 'danger' | 'default'; confirmLabel?: string; confirmIcon?: IconName; cancelLabel?: string; onConfirm: () => void; onCancel: () => void; loading?: boolean; /** Must be typed before the action enables. */ requireText?: string; icon?: IconName; children?: unknown; contained?: boolean; }
export interface TooltipProps { content: unknown; children: unknown; side?: 'top' | 'bottom'; delay?: number; id?: string; }
export interface PopoverProps { trigger: unknown; title?: string; ariaLabel?: string; open?: boolean; onOpenChange?: (open: boolean) => void; align?: 'start' | 'end'; width?: number | string; footer?: unknown; children?: unknown | ((close: () => void) => unknown); id?: string; className?: string; }

/* ---------- More inputs ---------- */
export interface ChoiceOption { value: string; label: string; description?: string; icon?: IconName; disabled?: boolean; }
export interface RadioGroupProps { options: (ChoiceOption | string)[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; name?: string; direction?: 'column' | 'row'; disabled?: boolean; invalid?: boolean; ariaLabel?: string; labelledBy?: string; describedBy?: string; id?: string; className?: string; }
export interface SegmentedControlProps { options: (ChoiceOption | string)[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; size?: 'md' | 'sm'; block?: boolean; disabled?: boolean; ariaLabel?: string; className?: string; }
export interface ComboOption extends ChoiceOption { /** Country code: flag before the label. */ flag?: string; /** Bank id: logo before the label. */ bank?: string; keywords?: string; }
export interface ComboboxProps extends ControlBaseProps { options: (ComboOption | string)[]; value?: string; defaultValue?: string; onChange?: (value: string, option: ComboOption | null) => void; placeholder?: string; clearable?: boolean; onSearch?: (query: string) => void; loading?: boolean; emptyText?: string; onCreate?: (text: string) => void; createLabel?: string; openOnFocus?: boolean; }
export interface MultiSelectProps extends ControlBaseProps { options: (ComboOption | string)[]; value?: string[]; defaultValue?: string[]; onChange?: (values: string[]) => void; placeholder?: string; max?: number; emptyText?: string; }
export interface AmountInputProps extends ControlBaseProps { value?: number | null; defaultValue?: number; onChange?: (value: number | null) => void; currency?: string; currencies?: string[]; onCurrencyChange?: (code: string) => void; decimals?: number; placeholder?: string; }
export interface NumberInputProps extends ControlBaseProps { value?: number | null; defaultValue?: number; onChange?: (value: number | null) => void; unit?: string; stepper?: boolean; min?: number; max?: number; step?: number; decimals?: boolean; placeholder?: string; }
export interface DateRange { start: string; end: string; }
/** Legacy name — renders DateRangePicker. */
export interface DateRangeInputProps extends DateRangePickerProps {}
export interface TimeInputProps extends ControlBaseProps { value?: string; defaultValue?: string; onChange?: (value: string) => void; step?: number; min?: string; max?: string; }
export interface PhoneValue { country: string; number: string; }
export interface PhoneInputProps extends ControlBaseProps { value?: PhoneValue; defaultValue?: PhoneValue; onChange?: (value: PhoneValue, e164: string) => void; countries?: string[]; placeholder?: string; }

/* ---------- Table: bulk work ---------- */
export interface BulkAction { id: string; label: string; icon?: IconName; danger?: boolean; disabled?: boolean; }
export interface BulkActionBarProps { count: number; total?: number; onSelectAll?: () => void; onClear: () => void; actions: BulkAction[]; onAction: (id: string) => void; floating?: boolean; className?: string; }
export interface SavedView { id: string; label: string; count?: number; pinned?: boolean; }
export interface SavedViewsProps { views: SavedView[]; value: string; onChange?: (id: string) => void; dirty?: boolean; onSave?: () => void; onSaveAs?: () => void; ariaLabel?: string; className?: string; }
export interface InlineEditProps { value: unknown; display?: unknown; type?: 'text' | 'number'; align?: 'left' | 'right'; label?: string; onSave: (value: unknown) => void; }

/* ---------- Workflow ---------- */
export interface LifecycleStep { id: string; label: string; date?: string; }
export interface StatusLifecycleProps { steps: LifecycleStep[]; current: string; rejected?: boolean; rejectedLabel?: string; ariaLabel?: string; className?: string; }
export interface ApprovalStep { id?: string; label: string; status?: 'approved' | 'pending' | 'rejected' | 'waiting' | 'skipped'; statusText?: string; person?: string; date?: string; note?: string; actions?: unknown; }
export interface ApprovalStepsProps { steps: ApprovalStep[]; ariaLabel?: string; className?: string; }
export interface ActivityItem { id?: string; day?: string; user?: string; action: unknown; icon?: IconName; tone?: 'success' | 'danger' | 'warning' | 'primary'; time: string; datetime?: string; changes?: { field: string; from?: unknown; to?: unknown }[]; note?: unknown; }
export interface ActivityTimelineProps { items: ActivityItem[]; groupByDay?: boolean; ariaLabel?: string; className?: string; }
export interface CommentItem { id?: string; user: string; role?: string; avatar?: string; time: string; datetime?: string; text: string; mine?: boolean; }
export interface CommentThreadProps { comments: CommentItem[]; onSubmit?: (text: string) => void; currentUser?: string; placeholder?: string; submitLabel?: string; emptyText?: string; ariaLabel?: string; className?: string; }

export interface SummaryCardItem { id?: string; label: string; value?: unknown; /** Small gray unit after the value (kg). */ unit?: string; /** Extra line under the value. */ hint?: string; flag?: string; bank?: boolean | string; }
export interface SummaryCardsProps { items: SummaryCardItem[]; /** Default = number of cards (max 6). */ columns?: number; /** wash = white 75% (inside RecordSummary); default soft gray for white sections. */ tone?: 'soft' | 'wash'; ariaLabel?: string; className?: string; }

export interface MenuButtonProps { label?: string; icon?: IconName; items: RowAction[]; onSelect?: (id: string) => void; size?: 'md' | 'lg'; variant?: 'secondary' | 'outline'; align?: 'start' | 'end'; disabled?: boolean; className?: string; }

export interface ImportDialogProps { open: boolean; onClose: () => void; /** Plural noun for the title: 'products'. */ entity?: string; title?: string; description?: string; /** Return a Promise to show loading and catch errors. */ onImport: (file: File) => void | Promise<unknown>; accept?: string; maxSizeMB?: number; formats?: string; dropTitle?: string; templateHref?: string; onDownloadTemplate?: () => void; templateLabel?: string; importLabel?: string; contained?: boolean; children?: unknown; }

/* ---------- App frame ---------- */
export interface AppShellProps { sidebar?: unknown; topbar?: unknown; /** full (default — list/table pages) · detail (960, left-aligned) · form (1144, centred). 'page' = old name for detail. */ width?: 'full' | 'detail' | 'form' | 'page'; mainClassName?: string; className?: string; children?: unknown; }

/* ---------- Pre-filled forms ---------- */
export interface NoticeBarProps { /** brand (solid teal, default) · accent (lime, dark teal text — pre-filled forms) · warning · info */ tone?: 'brand' | 'accent' | 'warning' | 'info'; icon?: IconName | string; title?: string; message?: unknown; children?: unknown; /** Buttons on the right (drawn light-on-dark). */ actions?: unknown; /** Controlled; omit to let the close button hide it. */ open?: boolean; onClose?: () => void; dismissible?: boolean; role?: 'status' | 'alert'; className?: string; }
export interface ToFillBadgeProps { label?: string; }

/* ---------- Rules v2 (3 Nov 2026) ---------- */
export interface InfoBannerProps { type?: 'info' | 'success' | 'warning' | 'danger'; title?: string; message?: unknown; children?: unknown; icon?: IconName; /** One action on the right (banner-action; danger in a danger banner). */ action?: ButtonProps; /** A second action as a text link. */ link?: { label: string; href?: string; onClick?: () => void }; dismissible?: boolean; open?: boolean; onClose?: () => void; className?: string; }
export interface ActivityButtonProps { count?: number; onClick?: () => void; label?: string; size?: 'sm' | 'md'; }
export interface DrawerProps { open: boolean; onClose: () => void; title: string; subtitle?: string; count?: number; /** 400 default · 440 activity · 640 forms. */ width?: number; headerActions?: unknown; toolbar?: unknown; footer?: unknown; /** Open decision — default false (modal rule). */ closeOnOverlay?: boolean; contained?: boolean; children?: unknown; }
export interface NotificationItem { id: string | number; group?: string; module?: 'clients' | 'billing' | 'config' | 'access' | 'masterdata' | 'success' | 'warning' | 'danger'; icon?: IconName; message: unknown; time: string; moduleLabel?: string; unread?: boolean; attention?: boolean; }
export interface NotificationDrawerProps { open: boolean; onClose: () => void; items: NotificationItem[]; attention?: boolean; loading?: boolean; hasMore?: boolean; onLoadMore?: () => void; onOpen?: (item: NotificationItem) => void; onItemAction?: (action: 'toggle' | 'open' | 'mute', item: NotificationItem) => void; onMarkAllRead?: () => void; onSettings?: () => void; onViewAll?: () => void; closeOnOverlay?: boolean; contained?: boolean; }
export interface ActivityEntry { id: string | number; group?: string; user?: string; action?: 'created' | 'updated' | 'enabled' | 'disabled' | 'status' | 'login' | 'email' | 'deleted'; icon?: IconName; text: unknown; changes?: { field?: string; from?: unknown; to?: unknown }[]; time: string; datetime?: string; full?: string; }
export interface ActivityFeedProps { items: ActivityEntry[]; className?: string; }
export interface ActivityDrawerProps { open: boolean; onClose: () => void; subject?: string; items: ActivityEntry[]; hasMore?: boolean; onLoadMore?: () => void; closeOnOverlay?: boolean; contained?: boolean; }
export interface QuickCreateItem { id: string; label: string; module?: NotificationItem['module']; icon?: IconName; }
export interface QuickCreateProps { label?: string; groups: { label?: string; items: QuickCreateItem[] }[]; onSelect?: (item: QuickCreateItem) => void; }
export interface ModuleTileProps { module?: QuickCreateItem['module']; icon?: IconName; size?: 28 | 36; className?: string; }
export interface TenantTheme { brandPrimary: string; brandPrimaryHover?: string; sidebarBg?: string; }
export interface BrandCheck { ok: boolean; onPrimary: '#ffffff' | '#111827' | null; contrast: number; warnings: string[]; error: string | null; }
/** Applies brand tokens as CSS variables on the tenant root; semantic/module/neutral tokens never change. */
export declare function applyTenantTheme(theme: TenantTheme, root?: HTMLElement): BrandCheck;
export declare function checkBrand(hex: string): BrandCheck;


/* ---------- v3 (4 Nov 2026): date pickers, stepper, accordion, extra inputs ---------- */
/** ISO date, YYYY-MM-DD. */
export type ISODate = string;
export type DateTone = 'brand' | 'success' | 'warning' | 'danger' | 'info';
export interface DateRangePreset { id?: string; label: string; start: ISODate; end: ISODate; }
export interface DateRules {
  /** Earliest selectable date. */ min?: ISODate;
  /** Latest selectable date. */ max?: ISODate;
  /** Dates that can't be picked: a list or a test. */ disabledDates?: ISODate[] | ((iso: ISODate) => boolean);
  disableWeekends?: boolean;
  /** Small status dots under days (ETA, holidays, due dates). */ marks?: Record<ISODate, DateTone | { tone: DateTone; label: string }>;
  /** 1 = Monday (default), 0 = Sunday. */ weekStartsOn?: 0 | 1;
  /** Override today (tests, previews). */ today?: ISODate;
}
export interface CalendarProps extends DateRules {
  mode?: 'single' | 'range' | 'multiple';
  /** single: ISO · range: { start, end } · multiple: ISO[] */ value?: ISODate | DateRange | ISODate[];
  defaultValue?: ISODate | DateRange | ISODate[];
  onChange?: (value: ISODate | DateRange | ISODate[]) => void;
  /** Months shown side by side (range pickers use 2). */ months?: 1 | 2;
  /** Range only: longest allowed range in days. */ maxDays?: number;
  /** Month first shown. */ defaultMonth?: ISODate;
  size?: 'sm' | 'md';
  ariaLabel?: string; className?: string;
}
export interface DatePickerProps extends DateRules {
  /** YYYY-MM-DD, or YYYY-MM-DDTHH:mm with `time`. */ value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Adds a time list and Apply; value gains THH:mm. */ time?: boolean;
  /** Minutes between time options (default 30). */ timeStep?: number;
  placeholder?: string;
  /** Clear (✕) button when filled (default true). */ clearable?: boolean;
  /** Open on click in the field (default true). Typing always works. */ openOnClick?: boolean;
  align?: 'start' | 'end';
  disabled?: boolean; readOnly?: boolean; invalid?: boolean; required?: boolean;
  id?: string; name?: string; ariaLabel?: string; describedBy?: string; className?: string;
}
export interface DateRangePickerProps extends DateRules {
  value?: DateRange; defaultValue?: DateRange;
  /** Fires on Apply (or when typed dates are valid). */ onChange?: (range: DateRange) => void;
  /** Quick ranges: 'past' (default), 'future', your own list, or false. */ presets?: 'past' | 'future' | DateRangePreset[] | false;
  /** Months in the dropdown (default 2; 1 under 720px). */ months?: 1 | 2;
  /** Longest allowed range in days. */ maxDays?: number;
  startLabel?: string; endLabel?: string; startPlaceholder?: string; endPlaceholder?: string;
  clearable?: boolean; align?: 'start' | 'end';
  disabled?: boolean; readOnly?: boolean; invalid?: boolean;
  id?: string; ariaLabel?: string; describedBy?: string; className?: string;
}
export interface MonthPickerProps {
  /** YYYY-MM */ value?: string; defaultValue?: string; onChange?: (value: string) => void;
  /** YYYY-MM-DD bounds. */ min?: ISODate; max?: ISODate; today?: ISODate;
  placeholder?: string; align?: 'start' | 'end';
  disabled?: boolean; readOnly?: boolean; invalid?: boolean; id?: string; ariaLabel?: string; describedBy?: string; className?: string;
}
export interface StepItem { label: string; description?: string; /** Overrides the status worked out from `current`. */ status?: 'complete' | 'current' | 'upcoming' | 'error'; optional?: boolean; /** Clickable even if not done yet. */ reachable?: boolean; }
export interface StepperProps { steps: StepItem[]; /** Index of the current step. */ current: number; /** Go back to a done step. */ onStepClick?: (index: number) => void; orientation?: 'horizontal' | 'vertical'; size?: 'sm' | 'md'; ariaLabel?: string; className?: string; }
export interface AccordionItem { id: string; title: string; description?: string; icon?: IconName; count?: number; status?: Status; disabled?: boolean; content: unknown; }
export interface AccordionProps { items: AccordionItem[]; /** Open ids. */ open?: string[]; defaultOpen?: string[]; onOpenChange?: (open: string[]) => void; /** false = only one open at a time (default true). */ multiple?: boolean; variant?: 'card' | 'plain'; id?: string; className?: string; }
export interface TagInputProps extends ControlBaseProps {
  value?: string[]; defaultValue?: string[]; onChange?: (values: string[]) => void;
  placeholder?: string; morePlaceholder?: string;
  /** Return true or an error message; invalid chips are marked red. */ validate?: (value: string) => true | string;
  transform?: (value: string) => string;
  max?: number; allowDuplicates?: boolean; separator?: RegExp; type?: 'text' | 'email';
}
export interface PasswordRule { id?: string; label: string; test: (value: string) => boolean; }
export interface PasswordInputProps extends ControlBaseProps {
  value?: string; defaultValue?: string; onChange?: (value: string, event: unknown) => void; placeholder?: string;
  /** New passwords: strength meter + rule checklist. */ strength?: boolean;
  rules?: PasswordRule[];
}
export interface CodeInputProps {
  /** Number of boxes (default 6). */ length?: number;
  value?: string; defaultValue?: string; onChange?: (code: string) => void;
  /** All boxes filled. */ onComplete?: (code: string) => void;
  type?: 'numeric' | 'alphanumeric'; mask?: boolean; group?: number; autoFocus?: boolean;
  disabled?: boolean; invalid?: boolean; id?: string; ariaLabel?: string; describedBy?: string; className?: string;
}
/** Parses 01 Jan 2026, 01/01/2026 (day first), 2026-01-01 → ISO, '' for empty, null when invalid. */
export declare function parseDate(text: string): ISODate | '' | null;
/** ISO → "01 Jan 2026". */
export declare function formatDate(iso: ISODate): string;
export declare function datePresets(kind: 'past' | 'future', today: ISODate): DateRangePreset[];

/* ---------- v7 (27 Nov 2026): screen rules — filter panel, detail tabs, forms, documents, invoices ---------- */
/** Interface merging: new props on existing components. */
export interface FilterBarProps {
  /** 'panel' (default): one Filters button + panel + applied chips. 'inline': the old one-dropdown-per-filter bar. */ mode?: 'panel' | 'inline';
  /** Open the panel on first render (previews, onboarding). */ defaultPanelOpen?: boolean;
  /** Filter id whose checkbox list starts open in the panel. */ openFilter?: string;
}
/** Extra DataTableCard props (27 Nov 2026). */
export interface DataTableCardFilterOptions {
  /** 'panel' (default) or 'inline' filters. */ filterMode?: 'panel' | 'inline';
  /** Filters applied on first render (shown as chips). */ defaultFilters?: FilterValue;
  defaultFiltersOpen?: boolean;
}
export interface FiltersButtonProps {
  filters: FilterDef[];
  value?: FilterValue;
  /** Fires on Apply with the whole draft. */ onChange?: (value: FilterValue) => void;
  defaultOpen?: boolean;
  openId?: string;
}
export interface AppliedFiltersProps {
  filters: FilterDef[];
  value?: FilterValue;
  /** Fires when a chip's ✕ or Clear all is used. */ onChange?: (value: FilterValue) => void;
}
export interface DetailTab {
  id: string; label: string; count?: number;
  /** Small outline buttons right of the tab bar while this tab is open (Add Carrier, Add Vessel…). */ actions?: ButtonProps[];
  content: unknown;
}
export interface DetailTabsProps {
  tabs: DetailTab[];
  value?: string; defaultTab?: string;
  onChange?: (id: string) => void;
  ariaLabel?: string; className?: string;
}
export interface DetailsCardProps {
  title: string;
  /** Material Symbol for the section strip. */ icon?: IconName;
  items: DetailItemProps[];
  /** Grid columns (default 4). */ columns?: number;
  actions?: unknown; className?: string;
}
export interface SectionTotalsItem { label: string; value: string; strong?: boolean; }
export interface SectionTotalsProps {
  /** Label / value pairs, right-aligned; the last one is bold. */ items: SectionTotalsItem[];
  className?: string;
}
export interface FormSpacerProps {}
export interface StatusFieldProps {
  /** 'active' | 'inactive' (default 'active'). */ value?: 'active' | 'inactive';
  defaultValue?: 'active' | 'inactive';
  onChange?: (value: 'active' | 'inactive') => void;
  label?: string; activeLabel?: string; inactiveLabel?: string;
  required?: boolean; disabled?: boolean; className?: string;
}
export interface FormActionsProps {
  /** With onSave / onDiscard and no children, renders Discard (ghost) · [Save as Draft] · Save (primary). */ onSave?: () => void;
  onDiscard?: () => void;
  /** Adds "Save as Draft" — only where drafts exist. */ onDraft?: () => void;
  saveLabel?: string; discardLabel?: string;
  saveDisabled?: boolean; saveDisabledReason?: string; loading?: boolean;
}
export interface DocumentRowProps {
  name: string;
  /** Document type shown above the file name (Bill of Lading). */ title?: string;
  size?: number | string; meta?: string;
  /** e.g. "From exporter" on files shared by the exporter. */ tag?: string;
  tagColor?: string;
  /** false hides the button. */ onView?: (() => void) | false;
  onDownload?: (() => void) | false;
  /** Only for the user's own files. */ onDelete?: () => void;
  type?: 'pdf' | 'sheet' | 'text' | 'image' | 'file';
  className?: string;
}
export interface FileChipProps {
  /** 'row' renders a DocumentRow (view + download). */ variant?: 'chip' | 'row';
  type?: 'pdf' | 'sheet' | 'text' | 'image' | 'file';
}
export interface ShipmentDocument extends DocumentRowProps { id?: string; own?: boolean; fromExporter?: boolean; }
export interface ShipmentDocumentsDialogProps {
  open?: boolean; contained?: boolean;
  title?: string; description?: string;
  documents: ShipmentDocument[];
  documentTypes?: string[];
  onClose?: () => void;
  onUpload?: (upload: { type: string; file: { name: string; size: number } }) => void;
  onDelete?: (doc: ShipmentDocument, index: number) => void;
}
export interface UploadFieldProps {
  placeholder?: string; accept?: string;
  onFile?: (file: { name: string; size: number }) => void;
  disabled?: boolean; invalid?: boolean; id?: string; describedBy?: string;
}
export interface PdfPreviewDialogProps {
  open?: boolean; contained?: boolean;
  fileName?: string; title?: string;
  /** Page count shown in the footer. */ pages?: number;
  onClose?: () => void; onDownload?: () => void;
}
export interface GeneratingCardProps {
  title?: string; text?: string;
  /** Cover only the nearest positioned parent instead of the screen. */ contained?: boolean;
}
export interface InvoicePreviewRowProps {
  /** Sales Invoice, Tax Invoice… */ type: string;
  newNumber: string;
  /** The number it replaces, shown struck through after " / ". */ currentNumber?: string;
  amount: string;
  icon?: IconName; className?: string;
}
export interface InvoiceHistoryRow {
  id?: string; number: string; date: string; amount: string;
  status: 'current' | 'replaced';
  replacedBy?: string; replacedByHref?: string;
  /** Disables Tax Invoice ("No sales tax"). */ noSalesTax?: boolean;
  onSales?: () => void; onTax?: () => void;
}
export interface InvoiceHistoryTableProps { rows: InvoiceHistoryRow[]; className?: string; }
export interface TagProps {
  /** Named colours: lc (green), nlc (blue), carrier / carrier-service (orange), na (grey). */ kind?: 'lc' | 'nlc' | 'carrier' | 'carrier-service' | 'na';
}
export interface AmountInputProps {
  /** Static prefix: a currency or unit (PKR, USD, Days). */ prefix?: string;
  unit?: string;
  /** 'sm' (32px) inside table cells. */ size?: 'sm' | 'md';
  readOnly?: boolean;
}
/** Extra RowAction fields for ActionMenu / RowActionsButton items. */
export interface RowActionExtras {
  /** Sub-text under the label. */ description?: string;
  /** Shown as the sub-text when the item is disabled ("Add booking info first"). */ disabledReason?: string;
}
/** Extra EditableColumn fields (27 Nov 2026). */
export interface EditableColumnOptions {
  /** 'checkbox' (e.g. Same as paid) or 'amount' (prefix input). */ type?: 'text' | 'number' | 'checkbox' | 'amount';
  prefix?: string; decimals?: number;
  /** When true the cell shows the read-only prefill state. */ lockedWhen?: (row: Record<string, unknown>) => boolean;
  lockedValue?: (row: Record<string, unknown>) => unknown;
}
export interface FormGridProps {
  /** Pop-up forms: 2 equal columns. Page forms default to 3 equal columns. */ popup?: boolean;
}
