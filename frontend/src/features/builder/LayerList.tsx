import { Reorder, useDragControls } from 'motion/react';
import { Icon } from '@/components/ui';
import { useT } from '@/i18n';
import type { Layer } from '@/types/api';

/**
 * Drag-to-reorder stack editor (top of the list = top of the food). Fixed layers (bun, base)
 * can't be dragged; keyboard users get up/down buttons on every movable layer.
 */
export function LayerList({ layers, fixedIds, onReorder }: { layers: Layer[]; fixedIds: Set<number>; onReorder: (bottomToTopIds: number[]) => void }) {
  const t = useT();
  const topFirst = [...layers].reverse();
  const ids = topFirst.map((l) => l.option_id);

  const commit = (topFirstIds: number[]) => {
    // Keep fixed layers at their original indices.
    const movable = topFirstIds.filter((id) => !fixedIds.has(id));
    const result = ids.map((id) => (fixedIds.has(id) ? id : movable.shift()!));
    onReorder([...result].reverse());
  };
  const move = (id: number, delta: number) => {
    const movable = ids.filter((x) => !fixedIds.has(x));
    const i = movable.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= movable.length) return;
    [movable[i], movable[j]] = [movable[j], movable[i]];
    let k = 0;
    commit(ids.map((x) => (fixedIds.has(x) ? x : movable[k++])));
  };

  return (
    <div>
      <p className="mb-2 text-xs text-muted">{t('builder.dragHint')}</p>
      <Reorder.Group axis="y" values={ids} onReorder={commit} className="space-y-1.5">
        {topFirst.map((l) => (
          <LayerRow key={l.option_id} layer={l} fixed={fixedIds.has(l.option_id)} onUp={() => move(l.option_id, -1)} onDown={() => move(l.option_id, 1)} />
        ))}
      </Reorder.Group>
    </div>
  );
}

function LayerRow({ layer, fixed, onUp, onDown }: { layer: Layer; fixed: boolean; onUp: () => void; onDown: () => void }) {
  const t = useT();
  const controls = useDragControls();
  return (
    <Reorder.Item value={layer.option_id} dragListener={false} dragControls={controls} drag={fixed ? false : 'y'}
      className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 text-sm">
      <button type="button" aria-label={t('builder.dragHint')} disabled={fixed} onPointerDown={(e) => !fixed && controls.start(e)}
        className="grid size-8 touch-none place-items-center rounded-lg text-muted enabled:cursor-grab disabled:opacity-30">
        <Icon name={fixed ? 'x' : 'grip'} size={16} />
      </button>
      <span className="size-3.5 rounded-full" style={{ background: layer.visual.color }} />
      <span className="flex-1 font-medium">{layer.name}{layer.quantity > 1 ? ` ×${layer.quantity}` : ''}</span>
      {fixed ? <span className="text-xs text-muted">{t('builder.fixedLayer')}</span> : (
        <span className="flex">
          <button type="button" onClick={onUp} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label={`${layer.name} ↑`}><Icon name="chevronDown" size={16} className="rotate-180" /></button>
          <button type="button" onClick={onDown} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label={`${layer.name} ↓`}><Icon name="chevronDown" size={16} /></button>
        </span>
      )}
    </Reorder.Item>
  );
}
