import type { ComponentProps } from 'react';
import { CampTimp } from './CampTimp';
import { Row, inputClass, type RowProps } from './Field';

/** Ca `Field`, pentru o zi: calendarul nostru. Stă separat, ca un formular fără dată să nu-l încarce. */
export const DateField = ({ label, compact, invalid, error, hint, className, 'data-css': dataCss, ...input }:
  RowProps & Omit<ComponentProps<typeof CampTimp>, 'type'>) => (
  <Row label={label} compact={compact} error={error} hint={hint} data-css={dataCss}>
    <CampTimp {...input} type="date" className={inputClass(className)} aria-invalid={invalid || !!error || undefined} />
  </Row>
);
