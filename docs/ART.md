# 赛点视觉资产

## 原创插画（imagegen）

- `public/art/arena.webp`：大厅顶部背景的电竞场馆灯光与拱架，由站点叠加渐变压暗使用。
- `public/art/covers.webp`：2×2 插画图集，分别用作大厅第 2～4 个入口（战术板、猜选手、战术自走棋）的封面；第 1 个入口（地图 BP）使用 `public/maps/dust2.png` 实景。页面上的所有文字、图标、计分和可操作地图由站点绘制。

## 地图素材

地图已从早期的手绘示意图换成 CS2 游戏原图，用户逐张核对后确认（核对页保留在 `map-review/index.html`，原始文件在 `map-review/references/` 与 `map-review/untraded/`）。

### `public/maps/<slug>.png` — BP 实景

七张地图各一张 1920×1080 的实景图，Nuke 额外有 `nuke_lower.png`（下层）。用于 BP 选禁图卡片、结果大屏、大厅图池缩略图、战术板和自走棋选图页。

- 来源：[CS2 Map Icons](https://github.com/MurkyYT/cs2-map-icons)，实景版权归 Valve 所有。
- 原图直接使用，未做 AI 放大或重绘，避免改变建筑与通道细节。

### `public/maps/<slug>-radar.png` — 雷达

七张地图各有一张 1024×1024 的雷达图，Nuke 上层、下层各一张。战术板的「雷达」视图显示原图，并在浏览器中提亮。自走棋的部署、实战与回合回顾直接显示原始雷达，不加提亮滤镜或矢量地形叠层。

- 来源：同上，雷达图像与地图数据版权归 Valve 所有。
- Cache 采用新版雷达（`de_cache_radar_psd`），核对页中的另一版（`de_cache_radar_tga`）未在站点使用。

### `shared/navigation/de_*.svg` — 推演底图

八张（七图 + Nuke 下层）可通行区域轮廓矢量图，按 `fill-opacity` 分层表示高度/楼层。

- 来源：[The Untraded Authors](https://github.com/untraded/untraded/blob/main/docs/replay-format.md#radars)，许可 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- 用于战术板的矢量轮廓，以及自走棋服务端 `server/terrain.js` 的可通行网格和视野遮挡判定。
- 署名显示在战术板下方、导出图片底部和自走棋画布下方；再分发或修改这些轮廓时需保留署名与许可说明。

## 地图数据与路线

- `shared/arenas.js`：每张地图的坐标框架、包点/出生点/报点地标（1024×1024 雷达坐标）与可通行走廊（线段连接关系）。
- `shared/maps.js`：按 `shared/lanes.json` 展开每段走廊的多段线并计算长度；自走棋寻路、部署预览与实际移动共用同一组折线。
- `scripts/build-routes.js`：在 `server/terrain.js` 的可通行网格上，用带离墙代价的最短路为每条走廊生成折线，写出 `shared/lanes.json`。修改地标或更换导航轮廓后运行 `node scripts/build-routes.js` 重新编译，并重新跑 `npm test`（七图完整对局会验证路线连通）。
- `server/terrain.js` 里的 `steps` 记录了 Mirage B 二楼、Dust II Xbox、Inferno B 喷泉三处可通行的上下落差缺口，其余墙面缝隙保持不可通过。
- `shared/legacy-points.json` 存储旧版地标坐标。`client/board-layout.js` 根据同层地标估算旧战术的位置，保留超出旧画布范围的坐标。已保存为 `layout: 2` 的坐标直接显示。旧的位置可能已在早期版本丢失，打开原记录不会覆写它。
- `shared/tactics.js` 定义各地图的两条夹击路线和三种行进节奏。战术预览、实时虚线和服务端共用相同的走廊。变更坐标或指令格式时同步更新 `shared/maps.js` 的 `mapRevision`，重新构建并重启服务。
