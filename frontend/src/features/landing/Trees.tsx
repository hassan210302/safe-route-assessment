import { useMemo } from 'react'
import { Instances } from './Instances'
import { createGrassBatch, createTreeBatches } from './treeBatches'
import type { Plant } from './treePlacement'

export function Trees({ plants }: { plants: Plant[] }) {
  const batches = useMemo(() => [...createTreeBatches(plants), createGrassBatch()], [plants])
  return batches.map(({ key, side, ...batch }) => (
    <Instances key={key} {...batch}>
      <meshStandardMaterial vertexColors roughness={1} side={side} />
    </Instances>
  ))
}
