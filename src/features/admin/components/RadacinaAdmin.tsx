// Controalele adminului suprascriu primitivele publice cu aceeași specificitate.
import styles from './RadacinaAdmin.module.css';
import { useEffect, type ReactNode } from 'react';

/**
 * Rădăcina adminului (KTD2 din planul redesignului adminului).
 *
 * `data-forma="linii"` de pe `<html>` aduce paleta, litera și controalele site-ului. Clasa de
 * lângă el dă densitatea adminului, și ferestrelor puse direct în `<body>`. La ieșirea din admin
 * dispar amândouă.
 */
export const RadacinaAdmin = ({ children }: { children: ReactNode }) => {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('admin-pagina');
    html.dataset.forma = 'linii';
    return () => {
      html.classList.remove('admin-pagina');
      delete html.dataset.forma;
    };
  }, []);
  return <div className={styles['admin-app']} data-css="admin-app">{children}</div>;
};
