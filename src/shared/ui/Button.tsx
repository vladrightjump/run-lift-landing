import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'ghost' | 'link';
type Size = 'small' | 'normal' | 'large';

type Look = {
  /**
   * `primary` e acțiunea paginii, `secondary` alternativa ei, `ghost` o acțiune discretă,
   * `link` o acțiune dintr-un rând de text.
   */
  variant?: Variant;
  /** Mărimea literelor de afiș; `ghost`, `link` și `compact` au una singură. */
  size?: Size;
  /** Un `primary` cu litere de text și colțuri rotunjite, pentru ecranele de cont. */
  compact?: boolean;
  fullWidth?: boolean;
};

type ButtonProps =
  | (Look & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>)
  | (Look & { href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>);

const VARIANTS: Record<Variant, string> = {
  primary: styles.primary,
  secondary: styles.secondary,
  ghost: styles.ghost,
  link: styles.link,
};
const SIZES: Record<Size, string> = { small: styles.small, normal: styles.normal, large: styles.large };

/**
 * Butonul comun. Cu `href` e un link care arată la fel; fără, e un `<button>` care nu
 * trimite formularul decât dacă i se cere (`type="submit"`).
 */
export const Button = ({ variant = 'primary', size = 'normal', compact = false, fullWidth = false, className, ...rest }: ButtonProps) => {
  const poster = !compact && (variant === 'primary' || variant === 'secondary');
  const classes = [
    styles.button,
    poster && `${styles.display} ${SIZES[size]}`,
    compact && styles.compact,
    VARIANTS[variant],
    fullWidth && styles.fullWidth,
    className,
  ].filter(Boolean).join(' ');

  return rest.href === undefined
    ? <button type="button" {...rest} className={classes} />
    : <a {...rest} className={classes} />;
};
