import { useState } from 'react';
import { useSite, useSettings } from '../../shared/hooks/useSettings.js';
import Field from '../../shared/components/ui/Field.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import ChipPicker from './ChipPicker.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';

// Pick sizes and colors, get every combination (skips ones that already exist).
export default function VariantGenerator({
  sizeOptions,
  colorOptions,
  extras = [],
  variants,
  onChange,
}) {
  const { options } = useSite();
  const { branches, restaurant } = useSettings();
  // size, colour, then every extra option: each one is a list of picked values
  const dims = [
    { key: 'size', label: options.option1, options: sizeOptions },
    { key: 'color', label: options.option2, options: colorOptions },
    ...extras.map((extra) => ({ key: extra.key, label: extra.label, options: extra.values })),
  ];
  const [picked, setPicked] = useState({});
  const [stock, setStock] = useState(10);
  const pickedOf = (data) => picked[data.key] || [];
  const read = (variant, data) =>
    data.key === 'color'
      ? variant.color
      : data.key === 'size'
        ? variant.size
        : variant.extra?.[data.key] || '';
  const sig = (vals) => dims.map((dim) => String(vals[dim.key] || '').toLowerCase()).join('|');
  const count = dims.reduce((total, dim) => total * Math.max(pickedOf(dim).length, 1), 1);
  const any = dims.some((dim) => pickedOf(dim).length);

  const generate = () => {
    const have = new Set(
      variants.map((variant) =>
        sig(Object.fromEntries(dims.map((dim) => [dim.key, read(variant, dim)]))),
      ),
    );
    // every combination of the picked values (a dimension with nothing picked stays empty)
    let combos = [{}];
    for (const dim of dims)
      combos = combos.flatMap((combo) =>
        (pickedOf(dim).length ? pickedOf(dim) : ['']).map((val) => ({ ...combo, [dim.key]: val })),
      );
    const fresh = combos
      .filter((combo) => !have.has(sig(combo)))
      .map((combo) => ({
        id: null,
        color: combo.color || '',
        size: combo.size || '',
        extra: Object.fromEntries(
          extras.map((extra) => [extra.key, combo[extra.key] || '']).filter(([, val]) => val),
        ),
        sku: '',
        stock: Number(stock) || 0,
      }));
    onChange([...variants.filter((variant) => dims.some((dim) => read(variant, dim))), ...fresh]);
    setPicked({});
  };

  return (
    <div className="gen">
      <div>
        <strong>Create variants quickly</strong>
        <p className="field-hint" style={{ marginTop: 2 }}>
          Pick the options you sell. We create every combination (e.g. 3 sizes × 2 colours = 6
          variants) and skip the ones you already have.
        </p>
      </div>
      {dims.map((dim) => (
        <div key={dim.key}>
          <h3 className="pick-title">{dim.label} (optional)</h3>
          <ChipPicker
            allowCustom
            options={dim.options}
            selected={pickedOf(dim)}
            onChange={(list) =>
              setPicked((previousPicked) => ({ ...previousPicked, [dim.key]: list }))
            }
          />
        </div>
      ))}
      <div className="row">
        <div className="grow">
          {restaurant ? null : branches ? (
            <p className="field-hint">
              New variants start with no stock. Add it per branch under Branches.
            </p>
          ) : (
            <Field
              label="Stock for each new variant"
              icon="hash"
              type="number"
              inputMode="numeric"
              min="0"
              max={limits.stock}
              value={stock}
              onChange={(event) => setStock(event.target.value)}
            />
          )}
        </div>
        <Button
          type="button"
          variant="soft"
          disabled={!any}
          onClick={generate}
          style={{ alignSelf: 'end' }}
        >
          Create {count} variant{count === 1 ? '' : 's'}
        </Button>
      </div>
    </div>
  );
}
