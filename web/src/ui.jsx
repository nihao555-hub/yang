import React, { createContext, useCallback, useContext, useId } from 'react';
import { Dialog } from '@astryxdesign/core/Dialog';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Switch } from '@astryxdesign/core/Switch';
import { Slider } from '@astryxdesign/core/Slider';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { ProgressBar as AXProgressBar } from '@astryxdesign/core/ProgressBar';
import { EmptyState as AXEmptyState } from '@astryxdesign/core/EmptyState';
import { useToast as useAstryxToast } from '@astryxdesign/core/Toast';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Loader2, X } from 'lucide-react';
import { cx } from './utils.js';

/* --------------------------------- Toasts -------------------------------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const show = useAstryxToast();
  const push = useCallback((message, level = 'info') => {
    show({
      body: message,
      type: level === 'error' ? 'error' : 'info',
      autoHideDuration: level === 'error' ? 6000 : 4200,
    });
  }, [show]);
  return <ToastCtx.Provider value={push}>{children}</ToastCtx.Provider>;
}

/* --------------------------------- Modal --------------------------------- */
export function Modal({ open, onClose, title, subtitle, children, footer, width = 560 }) {
  return (
    <Dialog
      isOpen={open}
      onOpenChange={(next) => { if (!next) onClose?.(); }}
      width={width}
      purpose="form"
      padding={0}
    >
      <div className="ax-modal-head">
        <VStack gap={0.5}>
          <Heading level={3}>{title}</Heading>
          {subtitle && <Text type="supporting">{subtitle}</Text>}
        </VStack>
        <IconButton
          label="关闭"
          variant="ghost"
          size="sm"
          icon={<Icon icon={X} size="sm" />}
          onClick={onClose}
        />
      </div>
      <div className="ax-modal-body">{children}</div>
      {footer && (
        <HStack gap={2} hAlign="end" className="ax-modal-foot">
          {footer}
        </HStack>
      )}
    </Dialog>
  );
}

export function ConfirmDialog({ open, title, message, confirmText = '确认删除', danger = true, onConfirm, onClose, busy }) {
  return (
    <AlertDialog
      isOpen={open}
      title={title || '确认操作'}
      description={message || ''}
      actionLabel={confirmText}
      cancelLabel="取消"
      actionVariant={danger ? 'destructive' : 'primary'}
      isActionLoading={busy}
      onAction={onConfirm}
      onOpenChange={(next) => { if (!next) onClose?.(); }}
    />
  );
}

/* --------------------------------- Form ---------------------------------- */
export function Field({ label, hint, children, className }) {
  return (
    <div className={cx('ax-field', className)}>
      <HStack gap={1} vAlign="center">
        <Text type="supporting" weight="medium">{label}</Text>
        {hint && <Text type="supporting" color="secondary">{hint}</Text>}
      </HStack>
      {children}
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, label = '切换' }) {
  return (
    <Switch
      label={label}
      isLabelHidden
      value={!!checked}
      isDisabled={disabled}
      onChange={(value) => onChange?.(value)}
    />
  );
}

export function SliderField({ label, value, onChange, min, max, step = 1, suffix = '', hint }) {
  return (
    <Slider
      label={label}
      description={hint}
      value={value}
      min={min}
      max={max}
      step={step}
      valueDisplay="text"
      formatValue={(v) => `${v}${suffix}`}
      onChange={onChange}
    />
  );
}

/* --------------------------------- Misc ---------------------------------- */
export function Spinner({ size = 16 }) {
  return <Loader2 size={size} className="spin" />;
}

const PILL_VARIANT = {
  green: 'success',
  cyan: 'teal',
  red: 'error',
  amber: 'warning',
  purple: 'purple',
  pink: 'pink',
  muted: 'neutral',
};

export function StatusPill({ tone = 'muted', children }) {
  return <Badge variant={PILL_VARIANT[tone] || 'neutral'} label={children} />;
}

export function TypeBadge({ label, color }) {
  return (
    <span className="type-badge">
      <i style={{ background: color }} />
      {label}
    </span>
  );
}

export function EmptyState({ icon: IconComp, title, desc, action, compact }) {
  return (
    <AXEmptyState
      title={title}
      description={desc}
      icon={IconComp ? <Icon icon={IconComp} size="lg" /> : undefined}
      actions={action}
      isCompact={compact}
    />
  );
}

export function Sparkline({ data = [], color = 'var(--brand-cyan)', height = 38 }) {
  const gid = useId().replace(/:/g, '');
  if (!data.length) return <svg height={height} />;
  const w = 120;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / Math.max(data.length - 1, 1)) * w;
    const y = height - 4 - ((v - min) / span) * (height - 10);
    return [x, y];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${w},${height} L0,${height} Z`;
  return (
    <svg className="sparkline" viewBox={`0 0 ${w} ${height}`} height={height} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`sg-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#sg-${gid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function SectionHeader({ title, desc, extra }) {
  return (
    <HStack gap={3} vAlign="end" hAlign="between" wrap="wrap" className="ax-section-header">
      <VStack gap={0.5}>
        <Heading level={3}>{title}</Heading>
        {desc && <Text type="supporting" color="secondary">{desc}</Text>}
      </VStack>
      {extra}
    </HStack>
  );
}

export function ProgressBar({ value, max = 100, label = '进度' }) {
  return <AXProgressBar label={label} value={value} max={max} isLabelHidden />;
}
