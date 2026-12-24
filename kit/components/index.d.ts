import type * as React from 'react';
/* Types are documentation. node = anything React renders, fn = a callback. */
type node = React.ReactNode; type element = React.ReactElement; type fn = (...args: any[]) => void; type same = any; type ChangeEvent = React.ChangeEvent<any>;
export interface SidebarItemProps { id?: string; label: string; icon?: string; count?: number; nested?: boolean; href?: string; onClick?: fn; trail?: node }
export type MenuEntry = 'sep' | { heading: string } | { label: string; icon?: string; lead?: node; kbd?: string; description?: string; checked?: boolean; danger?: boolean; disabled?: boolean; onSelect?: fn };
export interface Mention { label: string; icon?: string; color?: string; kind?: string }
export interface IconProps { name: string; size?: number; color?: string; label?: string }
export declare function Icon(props: IconProps): React.ReactElement;
/** The page frame: sidebar on the lowest surface, content in a rounded frame beside it. */
export interface AppShellProps { /** A Sidebar */ sidebar: node; /** A PageHeader */ header?: node; /** Row under the header; wrap content in .ls-toolbar */ toolbar?: node; /** A Banner across the top of the frame */ banner?: node; /** Right column of cards, 340px */ rail?: node; /** CSS height, default 100vh */ height?: string; /** Page content; wrap in .ls-page for the standard gutter */ children: node }
export declare function AppShell(props: AppShellProps): React.ReactElement;
/** Primary navigation with collapsible sections and counts. */
export interface SidebarProps { /** An AccountMenu */ account: node; /** IconButtons beside the account, such as search */ actions?: node; /** Items take id, label, icon, count, nested, href */ sections: { title?: string; items: SidebarItemProps[] }[]; /** id of the current page */ active?: string; onNavigate?: (id: string) => void; footer?: node }
export declare function Sidebar(props: SidebarProps): React.ReactElement;
/** Primary navigation on phones: three to five destinations, 44px targets. */
export interface BottomTabBarProps { items: { id: string; label: string; icon: string; count?: number }[]; active: string; onChange?: (id: string) => void }
export declare function BottomTabBar(props: BottomTabBarProps): React.ReactElement;
/** The 44px bar at the top of the frame. */
export interface PageHeaderProps { title?: string; /** Replaces the title */ breadcrumb?: node; /** Beside the title, such as a star button */ meta?: node; actions?: node }
export declare function PageHeader(props: PageHeaderProps): React.ReactElement;
/** Heads a block of content inside a page. */
export interface SectionHeaderProps { title: string; count?: number; description?: string; actions?: node }
export declare function SectionHeader(props: SectionHeaderProps): React.ReactElement;
/** Where this page sits. The last item is the page itself. */
export interface BreadcrumbProps { items: { label: string; icon?: string; lead?: node; href?: string; onClick?: fn }[] }
export declare function Breadcrumb(props: BreadcrumbProps): React.ReactElement;
/** Returns to the parent page. */
export interface BackLinkProps { href?: string; onClick?: fn; children: string }
export declare function BackLink(props: BackLinkProps): React.ReactElement;
/** Pill tabs that switch views of one thing. */
export interface TabsProps { items: (string | { id: string; label: string; icon?: string; count?: number })[]; value?: string; defaultValue?: string; onChange?: (id: string) => void; /** Accessible name */ label?: string }
export declare function Tabs(props: TabsProps): React.ReactElement;
/** The workspace switcher and account actions at the top of the sidebar. */
export interface AccountMenuProps { workspace: string; user?: { email: string }; /** Replaces the default entries */ items?: MenuEntry[]; /** Avatar only */ compact?: boolean }
export declare function AccountMenu(props: AccountMenuProps): React.ReactElement;
/** Search and run anything from the keyboard. */
export interface CommandPaletteProps { groups: { heading?: string; items: { label: string; icon?: string; kbd?: string; keywords?: string; onSelect?: fn }[] }[]; /** What the commands act on */ context?: node; onClearContext?: fn; placeholder?: string; hint?: node; onClose?: fn }
export declare function CommandPalette(props: CommandPaletteProps): React.ReactElement;
/** Runs an action. Covers primary, secondary, ghost and destructive. */
export interface ButtonProps { variant?: 'primary' | 'secondary' | 'ghost' | 'raised' | 'danger' | 'danger-solid'; size?: 'sm' | 'md' | 'lg' | 'touch'; /** Icon name before the label */ icon?: string; /** Another company’s logo before the label. Use BrandMark */ mark?: node; /** Small icon after it */ iconEnd?: string; /** Spinner, and disables it */ loading?: boolean; block?: boolean; /** Renders a link */ href?: string; disabled?: boolean; onClick?: fn; children?: node }
export declare function Button(props: ButtonProps): React.ReactElement;
/** A button with only an icon. Always takes a label. */
export interface IconButtonProps { icon: string; /** Required */ label: string; /** Default ghost */ variant?: ButtonProps['variant']; size?: ButtonProps['size']; /** For toggles */ pressed?: boolean }
export declare function IconButton(props: IconButtonProps): React.ReactElement;
/** A button that opens another site in a new tab. */
export interface ExternalLinkButtonProps { href: string; variant?: ButtonProps['variant']; children: node }
export declare function ExternalLinkButton(props: ExternalLinkButtonProps): React.ReactElement;
/** Copies a value and confirms in place. */
export interface CopyButtonProps { value: string; label?: string; iconOnly?: boolean }
export declare function CopyButton(props: CopyButtonProps): React.ReactElement;
/** Joins related buttons, or a button and its menu. */
export interface ButtonGroupProps { /** Accessible name */ label?: string; /** Buttons, or a DropdownMenu as the last child */ children: node }
export declare function ButtonGroup(props: ButtonGroupProps): React.ReactElement;
/** Holds save and cancel at the bottom of a long form. */
export interface StickyActionBarProps { /** State on the left */ note?: node; /** Buttons, primary last */ children: node }
export declare function StickyActionBar(props: StickyActionBarProps): React.ReactElement;
/** A link in text or beside it. */
export interface TextLinkProps { href?: string; onClick?: fn; tone?: 'quiet'; inline?: boolean; /** New tab, with an icon */ external?: boolean; children: node }
export declare function TextLink(props: TextLinkProps): React.ReactElement;
/** One line of text. */
export interface TextFieldProps { icon?: string; prefix?: string; suffix?: node; /** For ids, hosts and codes */ mono?: boolean; /** 44px, for phones and sign-in */ size?: 'touch'; /** Set by Field */ invalid?: boolean; value?: string; onChange?: (e: ChangeEvent) => void; disabled?: boolean }
export declare function TextField(props: TextFieldProps): React.ReactElement;
/** A password with a show and hide button. */
export interface PasswordFieldProps { value?: string; onChange?: (e: ChangeEvent) => void; /** current-password by default; use new-password on sign-up */ autoComplete?: string }
export declare function PasswordField(props: PasswordFieldProps): React.ReactElement;
/** Boxes for a short code: from an email, or shown on another device. */
export interface CodeInputProps { /** How the boxes split. [3, 3] by default */ groups?: number[]; /** Characters it accepts. Digits by default, which opens the number pad */ chars?: string; /** For screen readers */ label?: string; value?: string; defaultValue?: string; onChange?: (code: string) => void; onComplete?: (code: string) => void; invalid?: boolean; /** The code is being checked */ busy?: boolean; done?: boolean; /** Shows a code instead of asking for one */ readOnly?: boolean; autoFocus?: boolean; /** Draws the caret without focus, for mockups */ caret?: boolean }
export declare function CodeInput(props: CodeInputProps): React.ReactElement;
/** Several lines of plain text. */
export interface TextAreaProps { rows?: number; invalid?: boolean; value?: string; onChange?: (e: ChangeEvent) => void }
export declare function TextArea(props: TextAreaProps): React.ReactElement;
/** Filters what is on the page as you type. */
export interface SearchFieldProps { value?: string; onChange?: (value: string) => void; placeholder?: string; /** Shortcut hint while empty */ kbd?: string }
export declare function SearchField(props: SearchFieldProps): React.ReactElement;
/** Picks one option from a short list. */
export interface SelectProps { options: (string | { value: string; label: string; icon?: string; lead?: node; description?: string })[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; placeholder?: string }
export declare function Select(props: SelectProps): React.ReactElement;
/** Searchable list for one or many values. */
export interface ComboboxProps { options: (string | { value: string; label: string; icon?: string; lead?: node })[]; multiple?: boolean; value?: string | string[]; onChange?: (value: string | string[]) => void; onCreate?: (query: string) => void; placeholder?: string }
export declare function Combobox(props: ComboboxProps): React.ReactElement;
/** Picks a date, or a start and end. */
export interface DatePickerProps { value?: string | string[]; defaultValue?: string | string[]; onChange?: (value) => void; range?: boolean; min?: string; today?: string; placeholder?: string }
export declare function DatePicker(props: DatePickerProps): React.ReactElement;
/** Drop zone with a list of what was added. */
export interface FileUploadProps { label?: string; hint?: string; accept?: string; multiple?: boolean; files?: FilePreviewProps[]; onFiles?: (files: File[]) => void; onRemove?: (file) => void }
export declare function FileUpload(props: FileUploadProps): React.ReactElement;
/** Turns options on, several at a time. */
export interface CheckboxProps { label?: node; help?: string; checked?: boolean; defaultChecked?: boolean; indeterminate?: boolean; round?: boolean; onChange?: (checked: boolean) => void }
export declare function Checkbox(props: CheckboxProps): React.ReactElement;
/** One choice from a few, all visible. */
export interface RadioGroupProps { label: string; options: (string | { value: string; label: string; help?: string; disabled?: boolean })[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; cards?: boolean }
export declare function RadioGroup(props: RadioGroupProps): React.ReactElement;
/** Turns one setting on or off, right away. */
export interface SwitchProps { label?: node; help?: string; /** Puts the switch after the label */ end?: boolean; checked?: boolean; defaultChecked?: boolean; onChange?: (checked: boolean) => void }
export declare function Switch(props: SwitchProps): React.ReactElement;
/** Two to four short options in one pill. */
export interface SegmentedControlProps { label: string; options: (string | { value: string; label: string; icon?: string; iconOnly?: boolean })[]; value?: string; defaultValue?: string; onChange?: (value: string) => void }
export declare function SegmentedControl(props: SegmentedControlProps): React.ReactElement;
/** Joins one control to its label, help text and validation. */
export interface FieldProps { label: string; help?: string; /** Marks the control invalid */ error?: string; success?: string; checking?: string; optional?: boolean; /** Exactly one control */ children: element }
export declare function Field(props: FieldProps): React.ReactElement;
/** The name of a field. */
export interface FieldLabelProps { htmlFor?: string; optional?: boolean; children: node }
export declare function FieldLabel(props: FieldLabelProps): React.ReactElement;
/** One sentence under a field, shown before anything goes wrong. */
export interface HelperTextProps { id?: string; children: node }
export declare function HelperText(props: HelperTextProps): React.ReactElement;
/** The result of checking a field. */
export interface InlineValidationProps { tone?: 'error' | 'success' | 'checking'; children: node }
export declare function InlineValidation(props: InlineValidationProps): React.ReactElement;
/** A titled group of fields: the reason on the left, the controls on the right. */
export interface FormSectionProps { title: string; description?: string; /** Fields */ children: node }
export declare function FormSection(props: FormSectionProps): React.ReactElement;
/** The prompt box: context chips, @ mentions, pickers, attachments, send and stop. */
export interface ComposerProps { value?: string; defaultValue?: string; onChange?: (text: string) => void; /** { label, icon?, color?, kind? } */ context?: Mention[]; onContext?: (context: Mention[]) => void; /** What @ can add */ mentions?: Mention[]; modes?: { id: string; label: string; icon?: string }[]; mode?: string; onMode?: (id: string) => void; pickers?: { label: string; value: string; icon?: string; items: MenuEntry[] }[]; files?: { name: string; progress?: number }[]; running?: boolean; onSend?: ({ text, context }) => void; onStop?: fn; onAttach?: fn; placeholder?: string }
export declare function Composer(props: ComposerProps): React.ReactElement;
/** One item in a list: 40px on one line, 57px with a subtitle. */
export interface ListRowProps { lead?: node; /** Short identifier */ id?: string; title: node; subtitle?: node; trail?: node; actions?: node; selected?: boolean; unread?: boolean; onClick?: fn; href?: string }
export declare function ListRow(props: ListRowProps): React.ReactElement;
/** Rows under collapsible headings with counts. */
export interface GroupedListProps { groups: { title: string; count?: number; icon?: string; lead?: node; defaultOpen?: boolean; children: node }[] }
export declare function GroupedList(props: GroupedListProps): React.ReactElement;
/** Sortable, selectable rows for comparing values. */
export interface DataTableProps { columns: { key: string; label: string; align?: 'right'; width?: number; sortable?: boolean; sortValue?: (row) => any; render?: (row) => node }[]; rows: object[]; rowKey?: string; selectable?: boolean; selected?: string[]; onSelect?: (keys: string[]) => void; defaultSort?: { key: string; dir: 'asc' | 'desc' }; caption?: string; empty?: node }
export declare function DataTable(props: DataTableProps): React.ReactElement;
/** Labels and values, as in a properties panel. */
export interface DescriptionListProps { items: { label: string; value: node; icon?: string; onClick?: fn }[]; labelWidth?: number }
export declare function DescriptionList(props: DescriptionListProps): React.ReactElement;
/** A panel that groups related content. */
export interface CardProps { title?: node; icon?: string; actions?: node; footer?: node; flush?: boolean; children: node }
export declare function Card(props: CardProps): React.ReactElement;
/** One app you can connect, with its state. */
export interface IntegrationCardProps { name: string; description: string; icon?: string; src?: string; color?: string; status?: 'connected' | 'attention' | 'error'; account?: string; badge?: string; onConnect?: fn; onOpen?: fn }
export declare function IntegrationCard(props: IntegrationCardProps): React.ReactElement;
/** Integration cards in columns that fit the width. */
export interface IntegrationGridProps { items?: IntegrationCardProps[]; /** li elements, instead of items */ children?: node }
export declare function IntegrationGrid(props: IntegrationGridProps): React.ReactElement;
/** One number that matters, with its change. */
export interface StatTileProps { label: string; value: node; delta?: string; trend?: 'up' | 'down'; note?: string }
export declare function StatTile(props: StatTileProps): React.ReactElement;
/** A person, a workspace (square) or an agent (`bot`). */
export interface AvatarProps { name: string; src?: string; size?: number; square?: boolean; bot?: boolean; /** For bots */ icon?: string }
export declare function Avatar(props: AvatarProps): React.ReactElement;
/** The rounded square that stands for an app, device or project. */
export interface AppIconTileProps { name: string; icon?: string; /** The service’s own icon */ src?: string; /** CSS color for tint and glyph */ color?: string; size?: number }
export declare function AppIconTile(props: AppIconTileProps): React.ReactElement;
/** Another company’s logo, as supplied or in one color. */
export interface BrandMarkProps { /** An SVG or PNG address, or a data URL */ src: string; mono?: boolean; /** For screen readers. Leave out when the label already says it */ name?: string; /** 18 by default. Inside a Button it follows the button’s size */ size?: number }
export declare function BrandMark(props: BrandMarkProps): React.ReactElement;
/** A word of status on a tinted chip. */
export interface BadgeProps { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'accent-deep'; icon?: string; children: node }
export declare function Badge(props: BadgeProps): React.ReactElement;
/** A label people apply, such as a category or scope. */
export interface TagProps { color?: string; icon?: string; small?: boolean; filled?: boolean; onRemove?: fn; children: string }
export declare function Tag(props: TagProps): React.ReactElement;
/** A dot and a word for live state. */
export interface StatusIndicatorProps { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent'; /** Off or paused */ hollow?: boolean; /** Spinner instead of the dot */ busy?: boolean; children: string }
export declare function StatusIndicator(props: StatusIndicatorProps): React.ReactElement;
/** Workflow state of a task: a ring that fills as work moves. */
export interface StatusIconProps { status: 'backlog' | 'todo' | 'progress' | 'review' | 'done' | 'canceled'; size?: number; label?: string }
export declare function StatusIcon(props: StatusIconProps): React.ReactElement;
/** Priority of a task, as bars. */
export interface PriorityIconProps { /** None, urgent, high, medium, low */ level: 0 | 1 | 2 | 3 | 4; size?: number }
export declare function PriorityIcon(props: PriorityIconProps): React.ReactElement;
/** How many things are waiting. */
export interface CountBadgeProps { count: number; max?: number; tone?: 'accent'; /** Read aloud after the number */ label?: string }
export declare function CountBadge(props: CountBadgeProps): React.ReactElement;
/** A keyboard shortcut. */
export interface KbdProps { keys: string | string[]; /** No key outline */ plain?: boolean }
export declare function Kbd(props: KbdProps): React.ReactElement;
/** Relative time, with the full date on hover. */
export interface TimestampProps { value: string | Date; now?: string | Date; /** Overrides the text */ children?: string }
export declare function Timestamp(props: TimestampProps): React.ReactElement;
/** Names an icon button and shows its shortcut. */
export interface TooltipProps { label: string; kbd?: string; side?: 'top' | 'bottom'; open?: boolean; children: element }
export declare function Tooltip(props: TooltipProps): React.ReactElement;
/** Sections that open one at a time. */
export interface AccordionProps { items: { title: string; icon?: string; meta?: string; children: node }[]; multiple?: boolean; defaultOpen?: string[] }
export declare function Accordion(props: AccordionProps): React.ReactElement;
/** A hairline between groups. */
export interface DividerProps { label?: string; vertical?: boolean }
export declare function Divider(props: DividerProps): React.ReactElement;
/** Code inside a sentence. */
export interface InlineCodeProps { children: string }
export declare function InlineCode(props: InlineCodeProps): React.ReactElement;
/** Highlighted code with line numbers and copy. */
export interface CodeBlockProps { code: string; title?: string; lineNumbers?: boolean; /** Lines to tint */ highlight?: number[]; plain?: boolean; copy?: boolean }
export declare function CodeBlock(props: CodeBlockProps): React.ReactElement;
/** A value to copy: a token, URL or command. */
export interface CopyFieldProps { value: string; label: string; masked?: boolean; mono?: boolean }
export declare function CopyField(props: CopyFieldProps): React.ReactElement;
/** A file’s changes, unified or side by side, with comments. */
export interface DiffViewProps { file: string; path?: string; /** Unified diff text */ patch: string; view?: 'unified' | 'split'; /** { R28: <node/> } */ comments?: Record<string, node>; onComment?: (line: string) => void; onExpand?: (fold) => void; viewed?: boolean; onViewed?: (viewed: boolean) => void; defaultCollapsed?: boolean; toolbar?: boolean }
export declare function DiffView(props: DiffViewProps): React.ReactElement;
/** Problems found in a review, grouped by kind, each with a resolve check. */
export interface ReviewFindingsProps { title?: string; groups: { label: string; items: { title: string; tag?: string; resolved?: boolean }[] }[]; onToggle?: (finding, resolved: boolean) => void; onOpen?: (finding) => void; actions?: node }
export declare function ReviewFindings(props: ReviewFindingsProps): React.ReactElement;
/** An image with its name and a way to open it. */
export interface ImagePreviewProps { src?: string; alt: string; name?: string; size?: string; ratio?: string; onOpen?: fn }
export declare function ImagePreview(props: ImagePreviewProps): React.ReactElement;
/** A file with its size, upload progress or error. */
export interface FilePreviewProps { name: string; size?: string; icon?: string; progress?: number; error?: string; onOpen?: fn; onDownload?: fn; onRemove?: fn }
export declare function FilePreview(props: FilePreviewProps): React.ReactElement;
/** A message about the whole page or workspace, across the top. */
export interface BannerProps { tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; actions?: node; onDismiss?: fn; children: node }
export declare function Banner(props: BannerProps): React.ReactElement;
/** Confirms something that just happened, then leaves. */
export interface ToastProps { title: string; tone?: 'info' | 'success' | 'warning' | 'danger'; icon?: string; action?: string; onAction?: fn; onDismiss?: fn; children?: node }
export declare function Toast(props: ToastProps): React.ReactElement;
/** A message about one part of the page. */
export interface InlineAlertProps { tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral'; title?: string; actions?: node; children: node }
export declare function InlineAlert(props: InlineAlertProps): React.ReactElement;
/** Work in progress with no known length. */
export interface SpinnerProps { size?: number; label?: string }
export declare function Spinner(props: SpinnerProps): React.ReactElement;
/** Holds the shape of content while it loads. */
export interface SkeletonProps { width?: string | number; height?: number; circle?: boolean; radius?: number }
export declare function Skeleton(props: SkeletonProps): React.ReactElement;
/** Progress with a known end. Leave out `value` when it has none. */
export interface ProgressBarProps { /** 0 to 100 */ value?: number; label?: string; detail?: string; tone?: 'success' | 'danger' }
export declare function ProgressBar(props: ProgressBarProps): React.ReactElement;
/** Nothing here yet, and what to do about it. */
export interface EmptyStateProps { icon?: string; title: string; actions?: node; /** Larger type, for a full page */ page?: boolean; code?: string; children?: node }
export declare function EmptyState(props: EmptyStateProps): React.ReactElement;
/** Something failed to load. */
export interface ErrorStateProps { icon?: string; title?: string; actions?: node; onRetry?: fn; /** Larger type, for a full page */ page?: boolean; code?: string; children?: node }
export declare function ErrorState(props: ErrorStateProps): React.ReactElement;
/** No connection, with what still works. */
export interface OfflineStateProps { icon?: string; title?: string; actions?: node; onRetry?: fn; /** Larger type, for a full page */ page?: boolean; code?: string; children?: node }
export declare function OfflineState(props: OfflineStateProps): React.ReactElement;
/** A finished flow, and where to go next. */
export interface SuccessStateProps { icon?: string; title: string; actions?: node; /** Larger type, for a full page */ page?: boolean; code?: string; children?: node }
export declare function SuccessState(props: SuccessStateProps): React.ReactElement;
/** A task that needs full attention, over a scrim. */
export interface DialogProps { open?: boolean; onClose?: fn; title: node; description?: string; size?: 'lg'; /** Buttons, primary last */ footer?: node; footerStart?: node; headerActions?: node; contained?: boolean; children: node }
export declare function Dialog(props: DialogProps): React.ReactElement;
/** Asks once before something that can’t be undone. */
export interface ConfirmDialogProps { title: string; description: string; confirmLabel: string; cancelLabel?: string; destructive?: boolean; /** Must be typed first */ confirmText?: string; onConfirm: fn; onCancel: fn; contained?: boolean }
export declare function ConfirmDialog(props: ConfirmDialogProps): React.ReactElement;
/** A dialog or menu for phones. It floats just off the bottom edge and drags down to close. */
export interface BottomSheetProps { open?: boolean; onClose?: fn; title: string; description?: node; /** Avatar or AppIconTile, 40px */ lead?: node; /** Action or choice rows; checked makes them single choice */ items?: MenuEntry[]; footer?: node; /** Draws it inside a mockup */ contained?: boolean; children?: node }
export declare function BottomSheet(props: BottomSheetProps): React.ReactElement;
/** Details beside the page they came from. */
export interface SidePanelProps { open?: boolean; onClose?: fn; title: node; actions?: node; footer?: node; modal?: boolean; width?: number; contained?: boolean; children: node }
export declare function SidePanel(props: SidePanelProps): React.ReactElement;
/** Actions or choices that open from a button. */
export interface DropdownMenuProps { /** A Button or IconButton */ trigger: element; items: ({ label: string; icon?: string; lead?: node; kbd?: string; description?: string; checked?: boolean; danger?: boolean; disabled?: boolean; onSelect?: fn } | 'sep' | { heading: string })[]; /** Placeholder; adds a filter field */ search?: string; align?: 'end'; side?: 'top'; width?: number; defaultOpen?: boolean }
export declare function DropdownMenu(props: DropdownMenuProps): React.ReactElement;
/** A small panel of controls attached to a button. */
export interface PopoverProps { trigger: element; children: node | ((close: fn) => node); align?: 'end'; side?: 'top'; width?: number; label?: string; defaultOpen?: boolean }
export declare function Popover(props: PopoverProps): React.ReactElement;
/** The top of an integration’s page. */
export interface IntegrationDetailHeaderProps { name: string; description: string; icon?: string; src?: string; color?: string; status?: ConnectionStatusProps['status']; meta?: node; actions?: node }
export declare function IntegrationDetailHeader(props: IntegrationDetailHeaderProps): React.ReactElement;
/** Whether a service answers, and how to fix it. */
export interface ConnectionStatusProps { status: 'connected' | 'syncing' | 'attention' | 'expired' | 'offline' | 'off'; detail?: string; compact?: boolean; onFix?: fn; fixLabel?: string }
export declare function ConnectionStatus(props: ConnectionStatusProps): React.ReactElement;
/** The account a service is signed in with. */
export interface AccountLinkProps { service: string; icon?: string; color?: string; /** Leave out when nothing is linked */ account?: string; scopes?: string; linkedAt?: string; onLink?: fn; onUnlink?: fn }
export declare function AccountLink(props: AccountLinkProps): React.ReactElement;
/** What each agent may do: allow, ask or block. */
export interface PermissionMatrixProps { groups: { label: string; actions: { id: string; label: string; help?: string }[] }[]; columns: { id: string; label: string }[]; value?: Record<string, Record<string, 'allow' | 'ask' | 'block' | boolean>>; defaultValue?: same; onChange?: (value) => void; mode?: 'level' | 'check'; caption?: string }
export declare function PermissionMatrix(props: PermissionMatrixProps): React.ReactElement;
/** One agent: what it is doing, which apps it uses, and its state. */
export interface AgentRowProps { name: string; status?: 'working' | 'waiting' | 'idle' | 'paused' | 'failed'; task?: string; icon?: string; tools?: { name: string; icon: string; color?: string }[]; lastSeen?: string; onClick?: fn; menu?: MenuEntry[] }
export declare function AgentRow(props: AgentRowProps): React.ReactElement;
/** The page around signing in, codes and consent. */
export interface AuthLayoutProps { brand: { name: string; icon?: string; src?: string }; /** Right side of the header. One quiet link at most */ actions?: node; /** For mockups. Fills the window by default */ height?: string; children: node }
export declare function AuthLayout(props: AuthLayoutProps): React.ReactElement;
/** One step of signing in: a title, one thing to do, a quiet footer. */
export interface AuthCardProps { title: string; description?: node; icon?: string; /** Colors the icon */ tone?: 'success' | 'danger'; /** Replaces the icon, such as app tiles */ mark?: node; /** Under the title, such as a code to compare */ show?: node; foot?: node; children?: node }
export declare function AuthCard(props: AuthCardProps): React.ReactElement;
/** Sign in with Google, or with an email that gets a code. */
export interface SignInCardProps { app: string; /** Google by default. The id google has its logo already */ providers?: { id: string; label: string; mark?: node; lastUsed?: boolean }[]; onProvider?: (id: string) => void; onEmail?: (email: string) => void; defaultEmail?: string; /** A provider’s id, or email */ busy?: string; error?: node; /** Footer line */ terms?: node }
export declare function SignInCard(props: SignInCardProps): React.ReactElement;
/** Asks for the code that was just emailed. */
export interface EmailCodeCardProps { email: string; groups?: number[]; onSubmit?: (code: string) => void; onResend?: fn; onChangeEmail?: fn; /** Seconds before a new code can be sent. 30 by default */ resendIn?: number; busy?: boolean; done?: boolean; /** Hides again once the code is edited */ error?: string; defaultCode?: string; /** Set it on a real page */ autoFocus?: boolean; /** For mockups */ caret?: boolean }
export declare function EmailCodeCard(props: EmailCodeCardProps): React.ReactElement;
/** Links a terminal, TV or app by the code it shows. */
export interface DeviceCodeCardProps { /** Account the device will be linked to */ user: string; /** From the link. Switches to comparing */ code?: string; /** [4, 4] by default */ groups?: number[]; chars?: string; onSubmit?: (code: string) => void; /** The codes don’t match */ onReject?: fn; /** Use another account */ onSwitch?: fn; busy?: boolean; error?: string; defaultCode?: string; /** Set it on a real page */ autoFocus?: boolean; /** For mockups */ caret?: boolean }
export declare function DeviceCodeCard(props: DeviceCodeCardProps): React.ReactElement;
/** Asks a person to let an app or device in. */
export interface ConsentScreenProps { app: { name: string; icon?: string; src?: string; color?: string }; service: same; /** “Let App use your Service?” by default */ title?: string; user: string; details?: { label: string; value: node }[]; allows: { title: string; detail?: string; icon?: string }[]; denies?: same; /** Above the list, so it shows before the buttons on any screen */ warning?: node; /** How long access lasts */ duration?: node; onAllow?: fn; onDeny?: fn; allowLabel?: string; denyLabel?: string; /** Last line */ note?: node; busy?: boolean }
export declare function ConsentScreen(props: ConsentScreenProps): React.ReactElement;
/** One request from an agent, ready to approve or deny. */
export interface ApprovalCardProps { agent: string; title: string; reason?: string; details?: { label: string; value: node }[]; risk?: 'low' | 'medium' | 'high'; /** Until it expires */ seconds?: number; decision?: 'approved' | 'denied' | 'expired'; decidedBy?: string; /** “Always allow” choices */ remember?: MenuEntry[]; busy?: 'approve' | 'deny'; onApprove?: fn; onDeny?: fn; onOpen?: fn }
export declare function ApprovalCard(props: ApprovalCardProps): React.ReactElement;
/** The full request: what, why, and the exact payload. */
export interface ApprovalDetailProps { agent: string; title: string; reason?: string; details?: { label: string; value: node }[]; risk?: 'low' | 'medium' | 'high'; riskNote?: string; /** CodeBlock, DiffView or a Card */ payload?: node; seconds?: number; decision?: 'approved' | 'denied' | 'expired'; remember?: MenuEntry[]; onApprove?: fn; onDeny?: fn }
export declare function ApprovalDetail(props: ApprovalDetailProps): React.ReactElement;
/** Approve and deny, side by side. */
export interface ApprovalBarProps { onApprove?: (scope: string) => void; onDeny?: fn; approveLabel?: string; denyLabel?: string; remember?: MenuEntry[]; busy?: 'approve' | 'deny'; disabled?: boolean; size?: ButtonProps['size']; /** Left side */ children?: node }
export declare function ApprovalBar(props: ApprovalBarProps): React.ReactElement;
/** Time left before something expires. */
export interface CountdownLabelProps { seconds?: number; expiresAt?: string; prefix?: string; paused?: boolean; onExpire?: fn }
export declare function CountdownLabel(props: CountdownLabelProps): React.ReactElement;
/** What happened, newest first, split by day. */
export interface ActivityFeedProps { /** Each item’s text goes in `text` */ days: { label: string; items: ActivityRowProps[] }[]; now?: string; label?: string }
export declare function ActivityFeed(props: ActivityFeedProps): React.ReactElement;
/** One event in a feed: who, what, when. */
export interface ActivityRowProps { actor?: string; bot?: boolean; /** Replaces the avatar */ icon?: string; tone?: 'success' | 'warning' | 'danger'; at?: string; now?: string; detail?: node; children: node }
export declare function ActivityRow(props: ActivityRowProps): React.ReactElement;
/** Splits a feed by day: Today, Yesterday, then the date. */
export interface DaySeparatorProps { children: string }
export declare function DaySeparator(props: DaySeparatorProps): React.ReactElement;
/** Builds a filter from fields, then saves it as a view. */
export interface FilterBarProps { fields: { label: string; icon?: string; options: string[] }[]; filters?: { field: string; op: string; value: string }[]; defaultFilters?: same; onChange?: (filters) => void; onSave?: fn; /** Right side */ children?: node }
export declare function FilterBar(props: FilterBarProps): React.ReactElement;
/** Where you are in a setup, and what is left. */
export interface SetupStepperProps { steps: { title: string; description?: string }[]; current?: number; /** Current step failed */ error?: boolean; horizontal?: boolean; /** Shown under the current step */ children?: node }
export declare function SetupStepper(props: SetupStepperProps): React.ReactElement;
/** One thing to do or one check that ran. */
export interface ChecklistItemProps { title: string; description?: string; state?: 'done' | 'busy' | 'failed'; onChange?: (done: boolean) => void; action?: node }
export declare function ChecklistItem(props: ChecklistItemProps): React.ReactElement;
/** A signed-in device. */
export interface DeviceRowProps { name: string; kind?: 'laptop' | 'phone' | 'tablet' | 'monitor'; detail?: string; current?: boolean; trusted?: boolean; lastSeen?: string; now?: string; onRemove?: fn }
export declare function DeviceRow(props: DeviceRowProps): React.ReactElement;
/** An API token: its start, scopes and last use. */
export interface ApiTokenRowProps { name: string; prefix: string; scopes?: string[]; lastUsed?: string; expires?: string; now?: string; state?: 'expiring' | 'expired' | 'revoked'; onRevoke?: fn }
export declare function ApiTokenRow(props: ApiTokenRowProps): React.ReactElement;
/** How a request travels, and where it stops. */
export interface ConnectionDiagramProps { nodes: { title: string; detail?: string; icon: string; color?: string }[]; edges: { state: 'ok' | 'slow' | 'off' | 'wait'; label: string }[] }
export declare function ConnectionDiagram(props: ConnectionDiagramProps): React.ReactElement;
/** Devices and services found on the network, ready to add. */
export interface DiscoveryResultsProps { items: { id: string; name: string; detail: string; icon?: string; color?: string; match?: string; known?: boolean }[]; selected?: string[]; defaultSelected?: string[]; onChange?: (ids: string[]) => void; scanning?: boolean; onRescan?: fn; title?: string }
export declare function DiscoveryResults(props: DiscoveryResultsProps): React.ReactElement;
/** The current plan, what is used and when it renews. */
export interface PlanSummaryProps { name: string; price: string; badge?: string; usage?: { label: string; used: number; limit: number }[]; renews?: string; action?: node; features?: node }
export declare function PlanSummary(props: PlanSummaryProps): React.ReactElement;
/** Rounded group of rows inside a BottomSheet. Takes a DescriptionList or plain content. */
export declare function SheetGroup(props: { label?: string; children?: node }): React.ReactElement;
declare global { interface Window { LS: Record<string, any> } }
