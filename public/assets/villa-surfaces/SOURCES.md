# 日式别墅材质来源

本目录的 JPG 是 [Poly Haven](https://polyhaven.com/textures) 发布的 1K 原始材质文件。根据 [Poly Haven 的资产许可](https://polyhaven.com/license)，这些材质适用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，可以随项目分发。应用直接读取本地文件。

| 文件前缀 | 场景用途                 | 原始材质                                                     | 作者                               |
| -------- | ------------------------ | ------------------------------------------------------------ | ---------------------------------- |
| wood     | 室内木作、地板           | [Kitchen Wood](https://polyhaven.com/a/kitchen_wood)         | Rob Tuytel                         |
| cedar    | 庭院梁柱的旧木纹理       | [Wood Table](https://polyhaven.com/a/wood_table)             | Dimitrios Savva                    |
| textile  | 布艺、透光织物           | [Rough Linen](https://polyhaven.com/a/rough_linen)           | colormass 摄影，Rico Cilliers 处理 |
| tile     | 浴室和庭院砂岩面层       | [Sandstone Cracks](https://polyhaven.com/a/sandstone_cracks) | Rob Tuytel                         |
| plaster  | 室内外灰泥墙             | [White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel                         |
| granite  | 室内石材、庭院踏石和石灯 | [Rock 01](https://polyhaven.com/a/rock_01)                   | Rob Tuytel                         |
| rock     | 水边苔石                 | [Mossy Rock](https://polyhaven.com/a/mossy_rock)             | Rob Tuytel                         |
| moss     | 带有落叶和苔藓的地表     | [Forest Leaves 02](https://polyhaven.com/a/forest_leaves_02) | Rob Tuytel                         |
| roof     | 曲面屋瓦的细颗粒表层     | [Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03)   | Rob Tuytel                         |

每组 JPG 包含 `color`、`normal`、`roughness` 三个通道，分别取自官方的 `Diffuse`、`nor_gl` 和 `Rough`。颜色使用 sRGB，法线和粗糙度按线性数据采样。场景通过材质乘色补偿每组纹理的平均底色，木纹方向通过 UV 旋转调整。贴图文件仅在本地重命名。

## 复现

- 在项目根目录运行 `python scripts/villaSurfaceScans.py`。脚本按 [Poly Haven API 使用条款](https://github.com/Poly-Haven/Public-API/blob/master/ToS.md) 标识项目，并根据官方元数据核对文件大小和 MD5。已匹配的 JPG 会跳过下载。
- 拉丝金属和榻榻米使用项目原有的程序纹理。运行 `python scripts/villaSurfaces.py metal tatami` 可离线生成相应 WebP，需要 NumPy、SciPy 和 Pillow。省略参数可复现最初的七组程序材质，生成的 WebP 与 JPG 分开存放。
