export type Tone = 'default' | 'accent' | 'success' | 'warning' | 'danger'

export const toneSoft: Record<Tone, string> = {
  default: 'bg-muted/10 text-foreground',
  accent: 'bg-accent-soft text-accent-soft-foreground',
  success: 'bg-success-soft text-success-soft-foreground',
  warning: 'bg-warning-soft text-warning-soft-foreground',
  danger: 'bg-danger-soft text-danger-soft-foreground',
}

export const toneSolid: Record<Tone, string> = {
  default: 'bg-muted',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}
