import { useSite } from '../../../shared/hooks/useSettings.js';
import { swatchOf } from '../../../shared/lib/swatch.js';
import { isStandard } from '../../../shared/lib/format.js';
import { dimsOf, valueOf } from '../../../shared/lib/options.js';
import Chip from '../../../shared/components/ui/Chip.jsx';

// Which values of dimension `i` can still be bought, given what is already chosen in the dimensions before it.
export const optionsFor = (variants, dims, sel, index) => {
  const before = dims.slice(0, index).filter((dim) => sel[dim.key]);
  const fits = variants.filter((variant) =>
    before.every((item) => valueOf(variant, item) === sel[item.key]),
  );
  const values = [...new Set(variants.map((variant) => valueOf(variant, dims[index])))].filter(
    Boolean,
  );
  return values.map((value) => ({
    value,
    ok: fits.some((fit) => fit.stock > 0 && valueOf(fit, dims[index]) === value),
  }));
};

// One group of choices per product option: Colour (with swatches), Size, then any extra options the store has.
// A group is hidden when the product has no real choice there (only "Standard" or nothing).
export default function VariantPicker({
  variants,
  swatches,
  dims: given,
  sel,
  onPick,
  firstMissingRef,
  showError,
}) {
  const { options } = useSite();
  const dims = given || dimsOf(options);
  let missingSet = false;
  return (
    <div className="stack" style={{ gap: 18 }}>
      {dims.map((dim, index) => {
        const choices = optionsFor(variants, dims, sel, index);
        if (!choices.length || choices.every((choice) => isStandard(choice.value))) return null;
        const missing = !sel[dim.key];
        const attachRef = missing && !missingSet; // the error scrolls to the first group still waiting for a choice
        if (attachRef) missingSet = true;
        return (
          <div
            key={dim.key}
            ref={attachRef ? firstMissingRef : undefined}
            className={showError && missing ? 'pick-error' : ''}
            data-option={dim.key}
          >
            <h3 className="pick-title">
              {dim.label}{' '}
              <span className={showError && missing ? 'err' : 'muted'}>
                {sel[dim.key] ||
                  (showError && missing ? `Please choose ${dim.label.toLowerCase()}` : '')}
              </span>
            </h3>
            <div className="chip-row">
              {choices.map((choice) => (
                <Chip
                  key={choice.value}
                  square={dim.key !== 'color'}
                  active={choice.value === sel[dim.key]}
                  swatch={
                    dim.key === 'color'
                      ? swatchOf(choice.value, swatches[choice.value.toLowerCase()])
                      : undefined
                  }
                  disabled={!choice.ok}
                  onClick={() => onPick(dim.key, choice.value)}
                >
                  {choice.value}
                </Chip>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
