import type { ComponentProps } from 'react';
import styles from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'ghost' | 'link' | 'danger' | 'danger-outline';
type Size = 'small' | 'normal' | 'large';

type Look = {
  /**
   * `primary` e acțiunea paginii, `secondary` alternativa ei, `ghost` o acțiune discretă,
   * `link` o acțiune dintr-un rând de text. `danger` confirmă o ștergere, iar
   * `danger-outline` o pornește de pe un rând.
   */
  variant?: Variant;
  /** `link` are una singură, ca și `ghost` cu litere de afiș. */
  size?: Size;
  /** Litere de text și colțuri rotunjite, pentru ecranele de cont și admin. Un `link` devine subliniat. */
  compact?: boolean;
  fullWidth?: boolean;
};

type ButtonProps =
  | (Look & { href: string } & ComponentProps<'a'>)
  | (Look & { href?: undefined } & ComponentProps<'button'>);

const VARIANTS: Record<Variant, string> = {
  primary: styles.primary,
  secondary: styles.secondary,
  ghost: styles.ghost,
  link: styles.link,
  danger: styles.danger,
  'danger-outline': styles.dangerOutline,
};
const SIZES: Record<Size, string> = { small: styles.small, normal: styles.normal, large: styles.large };

/**
 * Butonul comun. Cu `href` e un link care arată la fel; fără, e un `<button>` care nu
 * trimite formularul decât dacă i se cere (`type="submit"`).
 */
export const Button = ({ variant = 'primary', size = 'normal', compact = false, fullWidth = false, className, ...rest }: ButtonProps) => {
  const look = compact ? styles.compact : styles.display;
  const plain = variant === 'link' || (variant === 'ghost' && !compact);
  const classes = [
    styles.button,
    !plain && `${look} ${SIZES[size]}`,
    VARIANTS[variant],
    compact && variant === 'link' && styles.underlined,
    fullWidth && styles.fullWidth,
    className,
  ].filter(Boolean).join(' ');

  return rest.href === undefined
    ? <button type="button" {...rest} className={classes} />
    : <a {...rest} className={classes} />;
};
