import { MAX_COLS, MAX_ROWS, SIZES } from './room';
import { q } from './util';

export type Size = { rows: number; cols: number };

/** A preset list plus "Custom size…", which reveals rows × seats-per-row inputs. */
export function sizePickerHTML(id: string, label = 'Classroom size'): string {
  return `<div class="sizepick" id="${id}">
    <label>${label}<select class="sp-select">${SIZES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}<option value="custom">Custom size…</option></select></label>
    <div class="sp-custom" hidden>
      <label>Rows<input type="number" class="sp-rows" min="1" max="${MAX_ROWS}" inputmode="numeric"></label>
      <span aria-hidden="true">×</span>
      <label>Seats per row<input type="number" class="sp-cols" min="1" max="${MAX_COLS}" inputmode="numeric"></label>
      <b class="sp-total"></b>
      <span class="sp-slot"></span>
    </div>
  </div>`;
}

export type SizePicker = {
  /** The chosen size, or an error message when the custom numbers are out of range. */
  value(): Size | string;
  set(size: Size): void;
  isCustom(): boolean;
};

export function wireSizePicker(root: ParentNode, id: string, initial: Size, onPreset?: (s: Size) => void): SizePicker {
  const box = q(root, `#${id}`);
  const select = q<HTMLSelectElement>(box, '.sp-select');
  const custom = q(box, '.sp-custom');
  const rows = q<HTMLInputElement>(box, '.sp-rows');
  const cols = q<HTMLInputElement>(box, '.sp-cols');
  const total = q(box, '.sp-total');

  const showTotal = () => {
    const r = Number(rows.value), c = Number(cols.value);
    total.textContent = r > 0 && c > 0 ? `= ${r * c} seats` : '';
  };
  const set = ({ rows: r, cols: c }: Size) => {
    const preset = SIZES.find((s) => s.rows === r && s.cols === c);
    select.value = preset ? preset.id : 'custom';
    custom.hidden = !!preset;
    rows.value = String(r);
    cols.value = String(c);
    showTotal();
  };
  set(initial);

  select.addEventListener('change', () => {
    const preset = SIZES.find((s) => s.id === select.value);
    custom.hidden = !!preset;
    if (preset) {
      rows.value = String(preset.rows);
      cols.value = String(preset.cols);
      showTotal();
      onPreset?.({ rows: preset.rows, cols: preset.cols });
    } else rows.focus();
  });
  rows.addEventListener('input', showTotal);
  cols.addEventListener('input', showTotal);

  return {
    set,
    isCustom: () => select.value === 'custom',
    value() {
      const r = Number(rows.value), c = Number(cols.value);
      if (!Number.isInteger(r) || r < 1 || r > MAX_ROWS) return `Rows must be a whole number from 1 to ${MAX_ROWS}.`;
      if (!Number.isInteger(c) || c < 1 || c > MAX_COLS) return `Seats per row must be a whole number from 1 to ${MAX_COLS}.`;
      return { rows: r, cols: c };
    }
  };
}
