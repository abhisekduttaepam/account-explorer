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
  }
  .btn:hover:not(:disabled) {
    background: var(--rx-color-background-secondary);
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
    padding: 2px var(--rx-space-sm);
    border: 1px solid currentColor;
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
  .badge.green { color: var(--rx-color-green); }
  .badge.yellow { color: var(--rx-color-yellow); }
  .badge.red { color: var(--rx-color-red); }
`;
