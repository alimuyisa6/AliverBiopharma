export function resolveCurriculumUnitIds(units, selectedUnitId = '') {
  if (!selectedUnitId) return units.map((unit) => unit.id);

  const selectedNode = units.find((unit) => String(unit.id) === String(selectedUnitId));
  if (!selectedNode) return null;

  const unitById = new Map(units.map((unit) => [String(unit.id), unit]));
  const childrenByParent = new Map();
  for (const unit of units) {
    const parentId = unit.parent_id || null;
    if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
    childrenByParent.get(parentId).push(unit);
  }

  const pending = [selectedNode.id];
  const visited = new Set();
  const scopedUnitIds = [];
  while (pending.length) {
    const currentId = pending.pop();
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);
    const current = unitById.get(String(currentId));
    if (current) scopedUnitIds.push(current.id);
    for (const child of childrenByParent.get(currentId) || []) pending.push(child.id);
  }

  return scopedUnitIds;
}
