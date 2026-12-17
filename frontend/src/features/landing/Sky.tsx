import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { PMREMGenerator } from 'three'
import { createSkyTexture } from './skyTexture'

/** The visible sky, and the surroundings that paint, chrome and glass reflect. */
export function Sky() {
  const gl = useThree((state) => state.gl)
  const background = useMemo(() => createSkyTexture(false), [])
  const environment = useMemo(() => {
    const surroundings = createSkyTexture(true)
    const generator = new PMREMGenerator(gl)
    const target = generator.fromEquirectangular(surroundings)
    surroundings.dispose()
    generator.dispose()
    return target
  }, [gl])

  useEffect(() => () => background.dispose(), [background])
  useEffect(() => () => environment.dispose(), [environment])

  return (
    <>
      <primitive attach="background" object={background} />
      <primitive attach="environment" object={environment.texture} />
    </>
  )
}
