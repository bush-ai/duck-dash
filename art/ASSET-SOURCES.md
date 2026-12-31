# Opening-shot asset sources

These three assets were approved for the opening river stretch. Source downloads and preparation intermediates live under `art/source-downloads/` and `art/prepared/`; Vite only imports the optimized files in `src/assets/environment/`.

| Asset | Original source and license | Production asset | Source → optimized size | Preparation |
| --- | --- | --- | ---: | --- |
| Palm trio (Washingtonia robusta, LOD0) | [WillItBlender asset page](https://willitblender.dev/assets/01445efe-5024-4977-974b-4f04e582e1f6), marked CC0 | `src/assets/environment/palms.glb` | 6,800,916 → 1,176,208 bytes | Kept only the authored LOD0 trio; pruned collision and LOD1/2; texture cap 1024 and WebP. |
| Fern 02 | [Poly Haven Fern 02](https://polyhaven.com/a/fern_02), [Poly Haven CC0 license](https://polyhaven.com/license) | `src/assets/environment/fern-clumps.glb` | 1,143,468 → 307,028 bytes | Official Poly Haven 1k glTF; texture cap 1024 and WebP. Four authored clumps are instanced in the scene. |
| Boulder 01 | [Poly Haven Boulder 01](https://polyhaven.com/a/boulder_01), [Poly Haven CC0 license](https://polyhaven.com/license) | `src/assets/environment/boulder-01.glb` | 5,770,968 → 2,353,644 bytes | Official Poly Haven 1k glTF; welded and simplified to 54,122 triangles (from 66,122); texture cap 512 and WebP; seven instances in the opening bank. |

The three optimized environment files total **3,836,880 bytes (3.84 MB / 3.66 MiB)** before HTTP content encoding. Meshes are instanced so the source geometry is reused for repeated scenery. Asset preparation used the project-local `@gltf-transform/cli` 4.5.1; no system software was installed.

The official Poly Haven API files and their hashes are kept beside the source downloads. Two initial mirror downloads were rejected because their embedded metadata prohibited bulk downloads; those files were removed and are not referenced by the project.
