import { css } from 'lit';

export const buttonStyles = css`
  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  button:focus-visible,
  [tabindex]:focus-visible {
    outline: 2px solid var(--rx-color-focus);
    outline-offset: 2px;
  }
  .btn {
    padding: var(--rx-space-sm) var(--rx-space-md);
    border: 1px solid var(--rx-color-border);
    border-radius: var(--rx-radius);
    background: var(--rx-color-background);
    font-weight: 500;
    box-shadow: var(--rx-shadow-sm);
    transition: background var(--rx-transition), border-color var(--rx-transition), box-shadow var(--rx-transition);
  }
  .btn:hover:not(:disabled) {
    background: var(--rx-color-brand-soft);
    border-color: var(--rx-color-brand);
    color: var(--rx-color-brand-strong);
  }
  .btn.primary {
    background: var(--rx-color-brand);
    border-color: var(--rx-color-brand);
    color: var(--rx-color-background);
  }
  .btn.primary:hover:not(:disabled) {
    background: var(--rx-color-brand-strong);
    color: var(--rx-color-background);
  }
  .btn:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

export const badgeStyles = css`
  .badge {
    display: inline-flex;
    align-items: center;
    gap: var(--rx-space-xs);
    padding: 2px 10px;
    border: 1px solid transparent;
    border-radius: 999px;
    font-size: var(--rx-font-size-sm);
    font-weight: 600;
  }
  .badge::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .badge.green { color: var(--rx-color-green); background: var(--rx-color-green-soft); }
  .badge.yellow { color: var(--rx-color-yellow); background: var(--rx-color-yellow-soft); }
  .badge.red { color: var(--rx-color-red); background: var(--rx-color-red-soft); }
`;
