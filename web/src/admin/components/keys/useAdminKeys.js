import { useEffect } from 'react';
import { NAV } from '../../lib/shortcuts.js';

const visible = (el) => el.offsetParent !== null || el.getClientRects().length > 0;
const FIELD =
  'input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([disabled]):not([tabindex="-1"]), textarea:not([disabled]), select:not([disabled]), .select-trigger:not([disabled])';
const firstField = (root) => [...root.querySelectorAll(FIELD)].find(visible);

function focusNewVariant() {
  setTimeout(() => {
    const cards = document.querySelectorAll('.vcard');
    const last = cards[cards.length - 1];
    const el = last && firstField(last);
    if (el) {
      el.focus();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, 60);
}

// Page-level shortcuts for the admin. Everything uses Alt or Ctrl/Cmd, plus "Enter = next field" inside forms.
export function useAdminKeys({ navigate, openPalette, openGuide, openHelp }) {
  useEffect(() => {
    const onKey = (event) => {
      const mod = event.ctrlKey || event.metaKey;
      const code = event.code || '';
      if (event.isComposing) return;

      // ---- Ctrl/Cmd combinations
      if (mod && !event.altKey) {
        if (code === 'KeyK') {
          event.preventDefault();
          openPalette();
          return;
        }
        if (code === 'Slash') {
          event.preventDefault();
          openGuide();
          return;
        }
        if (code === 'KeyS') {
          event.preventDefault();
          const scope = document.querySelector('.sheet') || document.querySelector('.admin-main');
          const btn = event.shiftKey
            ? document.querySelector('[data-save-another]:not([disabled])')
            : [
                ...(scope?.querySelectorAll('button[type=submit], .savebar .btn:last-child') || []),
              ].find((item) => !item.disabled && visible(item));
          btn?.click();
          return;
        }
      }

      // ---- Alt combinations (no Ctrl/Cmd, no Shift)
      if (event.altKey && !mod && !event.shiftKey) {
        const letter = code.startsWith('Key') ? code.slice(3).toLowerCase() : '';
        const nav = NAV.find((item) => item[0] === letter);
        if (nav) {
          event.preventDefault();
          navigate(nav[1]);
          return;
        }
        if (code === 'KeyH') {
          event.preventDefault();
          openHelp();
          return;
        }
        if (code === 'KeyN') {
          event.preventDefault();
          document.querySelector('[data-new]:not([disabled])')?.click();
          return;
        }
        if (code === 'KeyV') {
          const add = document.querySelector('[data-add-variant]');
          if (add) {
            event.preventDefault();
            add.click();
            focusNewVariant();
          }
          return;
        }
        if (code === 'Slash') {
          event.preventDefault();
          const querySelector = document.querySelector('.tb-search input, input[type=search]');
          querySelector?.focus();
          querySelector?.select?.();
          return;
        }
        return;
      }

      // ---- Enter moves to the next field, like a spreadsheet (last field: the form submits)
      if (
        event.key === 'Enter' &&
        !event.altKey &&
        !mod &&
        !event.shiftKey &&
        !event.defaultPrevented
      ) {
        const { target } = event;
        if (
          target.tagName !== 'INPUT' ||
          !target.closest('.admin form') ||
          target.closest('[data-enter-submit]') ||
          target.type === 'search'
        )
          return;
        if (['checkbox', 'radio', 'file', 'submit', 'button'].includes(target.type)) return;
        const form = target.closest('form');
        const fields = [...form.querySelectorAll(FIELD)].filter(visible);
        const next = fields[fields.indexOf(target) + 1];
        const inVariant = target.closest('.vcard');
        if (inVariant && !next?.closest('.vcard')) {
          const add = document.querySelector('[data-add-variant]');
          if (add) {
            event.preventDefault();
            add.click();
            focusNewVariant();
            return;
          }
        }
        if (next) {
          event.preventDefault();
          next.focus();
          next.select?.();
        }
      }
    };
    // a number box must never change because the mouse wheel passed over it
    const onWheel = () => {
      const { activeElement } = document;
      if (activeElement?.tagName === 'INPUT' && activeElement.type === 'number')
        activeElement.blur();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('wheel', onWheel);
    };
  }, [navigate, openPalette, openGuide, openHelp]);
}
