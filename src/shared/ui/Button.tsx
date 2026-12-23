import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'ghost';

type Look = {
  /** `primary` e acțiunea paginii, `secondary` alternativa ei, `ghost` o acțiune discretă. */
  variant?: Variant;
  /** Contează la `primary` și `secondary`; `ghost` are o singură mărime. */
  size?: 'normal' | 'small';
  fullWidth?: boolean;
};

type ButtonProps =
  | (Look & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>)
  | (Look & { href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>);

const VARIANTS: Record<Variant, string> = {
  primary: styles.primary,
  secondary: styles.secondary,
  ghost: styles.ghost,
};

/**
 * Butonul comun. Cu `href` e un link care arată la fel; fără, e un `<button>` care nu
 * trimite formularul decât dacă i se cere (`type="submit"`).
 */
export const Button = ({ variant = 'primary', size = 'normal', fullWidth = false, className, ...rest }: ButtonProps) => {
  const classes = [
    styles.button,
    ...(variant === 'ghost' ? [] : [styles.display, size === 'small' ? styles.small : styles.normal]),
    VARIANTS[variant],
    fullWidth && styles.fullWidth,
    className,
  ].filter(Boolean).join(' ');

  return rest.href === undefined
    ? <button type="button" {...rest} className={classes} />
    : <a {...rest} className={classes} />;
};
